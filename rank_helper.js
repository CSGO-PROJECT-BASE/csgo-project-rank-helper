'use strict';
/*
 * CS:GO Project rank helper (28 September 2026)
 *
 * Signs in to Steam with a spare account, connects to the CS2 game servers
 * the way the game does, and answers one question for the Discord bot:
 * "what Premier rating and which Premier season medals does this player have?"
 *
 * This is the same data csst.at reads, straight from Valve, on a machine we
 * control. The bot asks:
 *
 *   GET /v1/profile?steamId=7656...        Authorization: Bearer <token>
 *   -> {"ok":true,"premier":15234,"premierWins":40,
 *       "medals":[{"season":3,"colour":4}], ...}
 *
 *   GET /v1/health   (no password)  -> {"ok":true,"steam":true,"gameServers":true}
 *
 * Medal colours are the CS Rating bands: 1 grey (0-4,999), 2 light blue
 * (5,000-9,999), 3 blue (10,000-14,999), 4 purple, 5 pink, 6 red, 7 gold.
 * Season One medals have no colour (0).
 *
 * Settings live in rank_helper.cfg next to this file. The helper writes that
 * file itself: it makes the bot's password and remembers the Steam sign-in
 * (a Steam refresh token, never the password).
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const readline = require('readline');
const SteamUser = require('steam-user');
const GlobalOffensive = require('globaloffensive');

const DIR = __dirname;
const CFG_PATH = path.join(DIR, 'rank_helper.cfg');
const COINS_PATH = path.join(DIR, 'premier_coins.json');
const ITEMS_GAME_URL =
    'https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/game/csgo/pak01_dir/scripts/items/items_game.txt';
const PREMIER_RANK_TYPE = 11;      // PlayerRankingInfo.rank_type_id for Premier
const ANSWER_TIMEOUT_MS = 12000;   // how long to wait for the game servers
const RESEND_AFTER_MS = 5000;      // ask a second time if there is no answer yet
const GAP_BETWEEN_ASKS_MS = 1500;  // one question at a time, gently
const CACHE_MS = 10 * 60 * 1000;

function log(line) {
    const now = new Date().toISOString().replace('T', ' ').slice(0, 19);
    console.log(`[${now}] ${line}`);
}

// ---------------------------------------------------------------- settings

let cfgUnreadable = false;

function readCfg() {
    const out = {};
    let text = '';
    try {
        if (fs.existsSync(CFG_PATH)) text = fs.readFileSync(CFG_PATH, 'utf8');
    } catch (err) {
        cfgUnreadable = err.code || err.message;
    }
    for (const line of text.split(/\r?\n/)) {
        const m = line.match(/^\s*([a-z_]+)\s*=\s*(.*?)\s*$/);
        if (m) out[m[1]] = m[2];
    }
    return out;
}

// 18 Oct 2026: after the host crashed, Windows refused to let the helper
// write this file ("EPERM: operation not permitted") and the helper crashed
// at every start. Now:
//   - it only writes the file when something in it actually changed, so a
//     normal start never touches it;
//   - if Windows refuses, it clears the file's Read-only, Hidden and System
//     ticks and tries once more;
//   - if that still fails, it says so in plain words and keeps running
//     instead of crashing.
function cfgText(cfg) {
    const lines = [
        '# CS:GO Project rank helper settings. The helper writes this file itself.',
        '# token: the password the Discord bot uses. Put it in the bot\'s .env as RANK_HELPER_TOKEN.',
        '# refresh_token: lets the helper sign in to Steam without the password. Keep this file private.',
        '# port: the port the bot connects to (open it in the Windows firewall).',
        '# keep_friends: extra Steam64 ids the helper never removes from its friends list (the owner is always kept).',
    ];
    for (const key of ['port', 'token', 'account', 'refresh_token', 'keep_friends']) {
        if (cfg[key]) lines.push(`${key}=${cfg[key]}`);
    }
    return lines.join('\r\n') + '\r\n';
}

function clearFileTicks(file) {
    if (process.platform !== 'win32') return;
    try {
        require('child_process').execFileSync('attrib', ['-r', '-h', '-s', file], { stdio: 'ignore' });
    } catch (err) { /* nothing more we can do here */ }
}

// Saves the settings, and says what to do when Windows does not allow it.
function writeCfg(cfg) {
    const text = cfgText(cfg);
    try {
        if (fs.existsSync(CFG_PATH) && fs.readFileSync(CFG_PATH, 'utf8') === text) return true;
    } catch (err) { /* could not read it, try writing anyway */ }
    for (let attempt = 1; attempt <= 2; attempt++) {
        try {
            fs.writeFileSync(CFG_PATH, text);
            return true;
        } catch (err) {
            if (attempt === 1 && ['EPERM', 'EACCES', 'EBUSY'].includes(err.code)) {
                clearFileTicks(CFG_PATH);
                continue;
            }
            log('');
            log('WINDOWS WOULD NOT LET THE HELPER SAVE rank_helper.cfg (' + err.code + ').');
            log('The helper keeps running, but this change is not saved.');
            log('Fix: close this window, then right-click "Fix the settings file - run as administrator.bat"');
            log('in this folder and choose Run as administrator. Then start the helper again.');
            log('');
            return false;
        }
    }
    return false;
}

// A crash can leave the settings file empty or full of rubbish. If the file
// is there but has no token in it, keep a copy before anything replaces it,
// so nothing is lost for good.
function keepCopyOfDamagedCfg() {
    try {
        if (!fs.existsSync(CFG_PATH)) return;
        const copy = CFG_PATH + '.bak-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
        fs.copyFileSync(CFG_PATH, copy);
        log('rank_helper.cfg had no bot password in it (maybe damaged by the crash). A copy was kept: ' + path.basename(copy));
    } catch (err) { /* best effort */ }
}

const cfg = readCfg();
if (cfgUnreadable) {
    // Never write a fresh file over one we could not read: it holds the
    // Steam sign-in and the bot's password.
    log('WINDOWS WOULD NOT LET THE HELPER OPEN rank_helper.cfg (' + cfgUnreadable + ').');
    log('Nothing has been changed. Close this window, then right-click');
    log('"Fix the settings file - run as administrator.bat" in this folder and choose Run as administrator.');
    log('Then start the helper again. (This window tries again by itself in 1 minute.)');
    setTimeout(() => process.exit(1), 60000);
    return;
}
if (!cfg.port) cfg.port = '3110';
if (!cfg.token || cfg.token.length < 16) {
    keepCopyOfDamagedCfg();
    cfg.token = crypto.randomBytes(20).toString('hex');
    log('Made a new bot password. Put the new token from rank_helper.cfg in the bot\'s .env as RANK_HELPER_TOKEN.');
}
if (!writeCfg(cfg) && !fs.existsSync(CFG_PATH)) {
    log('There is no settings file at all, so the bot cannot sign in to the helper until this is fixed.');
}

// ------------------------------------------------------ Premier medal table

// defindex -> [season, colour]. Bundled, and refreshed from Valve's own item
// list (as published by SteamDatabase) at every start, so a new season's
// medals are picked up without an update.
let coins = {};
try {
    coins = JSON.parse(fs.readFileSync(COINS_PATH, 'utf8'));
} catch (err) {
    log('Could not read premier_coins.json: ' + err.message);
}

function parseCoins(text) {
    const table = {};
    const re = /"(\d+)"\s*\{\s*"name"\s*"premier season coin s=(\d+)(?: c=(\d+))?(?: b=\d+)?"/g;
    let m;
    while ((m = re.exec(text)) !== null) {
        table[m[1]] = [Number(m[2]), Number(m[3] || 0)];
    }
    return table;
}

// Reads the list of medals again.
function refreshCoins() {
    https.get(ITEMS_GAME_URL, { timeout: 60000 }, (res) => {
        if (res.statusCode !== 200) {
            res.resume();
            log(`Medal list refresh skipped (HTTP ${res.statusCode}); using the saved list.`);
            return;
        }
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
            const table = parseCoins(Buffer.concat(chunks).toString('utf8'));
            const count = Object.keys(table).length;
            if (count < Object.keys(coins).length) {
                log(`Medal list refresh found only ${count} medals; keeping the saved list.`);
                return;
            }
            coins = table;
            fs.writeFileSync(COINS_PATH, JSON.stringify(coins));
            log(`Medal list refreshed: ${count} Premier season medals known.`);
        });
    }).on('error', (err) => log('Medal list refresh skipped: ' + err.message))
      .on('timeout', function () { this.destroy(new Error('timed out')); });
}

// -------------------------------------------------------------- Steam login

const user = new SteamUser({ dataDirectory: path.join(DIR, 'steam-data'), autoRelogin: true });
const csgo = new GlobalOffensive(user);
let steamReady = false;
let gcReady = false;
let usedRefreshToken = false;

function ask(question, hidden) {
    return new Promise((resolve) => {
        const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
        if (hidden) {
            rl._writeToOutput = (s) => {
                if (s.startsWith(question)) rl.output.write(question);
            };
        }
        rl.question(question, (answer) => {
            rl.close();
            if (hidden) process.stdout.write('\n');
            resolve(answer.trim());
        });
    });
}

// A Steam refresh token is a JWT: three parts, the middle one holding its
// expiry. A damaged or expired one is dropped here, before Steam sees it.
function tokenLooksUsable(token) {
    try {
        const parts = String(token).split('.');
        if (parts.length !== 3) return false;
        const payload = JSON.parse(Buffer.from(parts[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
        return !payload.exp || payload.exp * 1000 > Date.now() + 60000;
    } catch (err) {
        return false;
    }
}

// Signs in to Steam.
async function signIn() {
    if (cfg.refresh_token && !tokenLooksUsable(cfg.refresh_token)) {
        log('The saved Steam sign-in has expired or is damaged, so it has been removed. Sign in again below.');
        delete cfg.refresh_token;
        writeCfg(cfg);
    }
    if (cfg.refresh_token) {
        usedRefreshToken = true;
        log('Signing in to Steam...');
        try {
            user.logOn({ refreshToken: cfg.refresh_token });
            return;
        } catch (err) {
            log('The saved sign-in is damaged (' + err.message + '), so it has been removed. Sign in again below.');
            delete cfg.refresh_token;
            writeCfg(cfg);
        }
    }
    usedRefreshToken = false;
    console.log('');
    console.log('First sign-in. Use the SPARE Steam account made for this helper, never your own.');
    console.log('Type the account NAME you sign in to Steam with. Not the email address, and not the');
    console.log('profile name people see. You can find it at store.steampowered.com/account, at the top.');
    const account = cfg.account || await ask('Steam account name: ');
    const password = await ask('Steam password (it is not saved): ', true);
    cfg.account = account;
    writeCfg(cfg);
    log('Signing in to Steam. If Steam asks for a Steam Guard code, type it here.');
    user.logOn({ accountName: account, password });
}

user.on('refreshToken', (token) => {
    cfg.refresh_token = token;
    writeCfg(cfg);
    log('Steam sign-in saved. Next time the helper signs in by itself.');
});

user.on('loggedOn', () => {
    steamReady = true;
    log('Signed in to Steam. Connecting to the CS2 game servers...');
    // CS2 is free: make sure the helper account has it (harmless if it does).
    user.requestFreeLicense([730], (err) => {
        if (err) log('Could not add CS2 to the account (' + err.message + '). Add it by hand in Steam if the helper never connects.');
        user.gamesPlayed([730], true);
    });
});

user.on('disconnected', (eresult, msg) => {
    steamReady = false;
    gcReady = false;
    log(`Disconnected from Steam (${msg || eresult}). It reconnects by itself.`);
});

user.on('error', (err) => {
    steamReady = false;
    gcReady = false;
    log('Steam refused the sign-in: ' + err.message);
    const E = SteamUser.EResult;
    if (usedRefreshToken && [E.InvalidPassword, E.AccessDenied, E.Expired, E.Revoked, E.InvalidSignature]
        .includes(err.eresult)) {
        log('The saved sign-in no longer works, so it has been removed. Sign in again below.');
        delete cfg.refresh_token;
        writeCfg(cfg);
        signIn();
        return;
    }
    // 28 Sep 2026: a wrong name or password used to wait a minute and then
    // try the SAME saved account name again, so a mistyped name never went
    // away. Now both are asked for again straight away.
    if (!usedRefreshToken && err.eresult === E.InvalidPassword) {
        log(`Steam says the account name "${cfg.account}" and that password don't match.`);
        log('Check the account name at store.steampowered.com/account (it is not the email or the profile name).');
        delete cfg.account;
        writeCfg(cfg);
        signIn();
        return;
    }
    if (err.eresult === E.RateLimitExceeded || err.eresult === E.AccountLoginDeniedThrottle) {
        log('Steam has paused sign-ins after too many tries. Wait 30 minutes; the helper tries again by itself.');
        delete cfg.account;
        writeCfg(cfg);
        setTimeout(signIn, 30 * 60 * 1000);
        return;
    }
    if (err.eresult === E.LoggedInElsewhere) {
        log('Someone is playing CS2 on the helper account. Never play on it. Trying again in 2 minutes.');
        setTimeout(signIn, 120000);
        return;
    }
    log('Trying again in 1 minute.');
    setTimeout(signIn, 60000);
});

csgo.on('connectedToGC', () => {
    gcReady = true;
    log('Connected to the CS2 game servers. Ready for the bot.');
    // Self-test (28 Sep 2026): ask about the helper's own account, so the
    // window shows straight away whether the game servers answer questions.
    setTimeout(async () => {
        if (!gcReady || !user.steamID) return;
        const answer = await lookup(user.steamID.getSteamID64());
        if (answer.status === 200) {
            log('Self-test passed: the game servers answered a question about this account.');
        } else {
            log('Self-test FAILED: ' + answer.body.error + '. Take a screenshot of this window before you close it.');
        }
    }, 3000);
});

// Friends (29 Sep 2026). The game servers answered about the helper's own
// account but not about a stranger, which is how rank bots have always had
// to work: players add the helper as a Steam friend first. The helper
// accepts every friend request by itself.
//
// 9 Dec 2026: the friends list filled up because players were never taken
// off it. The old removal timers only lived in memory (lost at every
// restart), only ran after a successful answer, and the clear-out at start
// only kicked in above 150 and fired every removal at once. Now:
//   - anyone in keep_friends in rank_helper.cfg is never removed;
//   - a checked player is removed 2 minutes after their answer;
//   - anyone else still on the list after 60 minutes is removed by a sweep
//     that runs every 5 minutes, whether or not they were checked;
//   - when the helper first starts with this version, everyone except the
//     kept accounts is removed;
//   - removals go out one at a time, a second and a half apart, so Steam
//     does not ignore them, and waiting friend requests are accepted again
//     once there is room.
// When each friend was added is saved in friends_seen.json, so a restart
// does not forget it.
const SEEN_PATH = path.join(DIR, 'friends_seen.json');
const UNFRIEND_AFTER_ANSWER_MS = 2 * 60 * 1000;
const UNFRIEND_UNCHECKED_AFTER_MS = 60 * 60 * 1000;
const SWEEP_EVERY_MS = 5 * 60 * 1000;
const GAP_BETWEEN_REMOVALS_MS = 1500;

function keptFriends() {
    const kept = new Set();
    for (const id of String(cfg.keep_friends || '').split(/[\s,;]+/)) {
        if (/^7656119\d{10}$/.test(id)) kept.add(id);
    }
    if (user.steamID) kept.add(user.steamID.getSteamID64());
    return kept;
}

function isFriend(steamId) {
    return Boolean(user.myFriends) && user.myFriends[steamId] === SteamUser.EFriendRelationship.Friend;
}

function currentFriends() {
    return Object.keys(user.myFriends || {}).filter(isFriend);
}

// steamId -> time first seen as a friend (ms). null means the file has never
// been written, which is how the first run of this version is spotted.
let friendsSeen = null;
function loadSeen() {
    try {
        if (fs.existsSync(SEEN_PATH)) {
            const data = JSON.parse(fs.readFileSync(SEEN_PATH, 'utf8'));
            friendsSeen = new Map(Object.entries(data).map(([id, at]) => [id, Number(at) || Date.now()]));
        }
    } catch (err) {
        log('friends_seen.json could not be read (' + (err.code || err.message) + '); starting it again.');
        friendsSeen = new Map();
    }
}
let seenSaveTimer = null;
function saveSeenSoon() {
    if (seenSaveTimer) return;
    seenSaveTimer = setTimeout(() => {
        seenSaveTimer = null;
        try {
            fs.writeFileSync(SEEN_PATH, JSON.stringify(Object.fromEntries(friendsSeen || new Map())));
        } catch (err) {
            log('Could not save friends_seen.json (' + (err.code || err.message) + ').');
        }
    }, 2000);
}
function markSeen(steamId) {
    if (!friendsSeen) friendsSeen = new Map();
    if (!friendsSeen.has(steamId)) {
        friendsSeen.set(steamId, Date.now());
        saveSeenSoon();
    }
}
function forgetSeen(steamId) {
    if (friendsSeen && friendsSeen.delete(steamId)) saveSeenSoon();
}

// One removal at a time.
const removalQueue = [];
const queuedForRemoval = new Set();
let removing = false;
function queueRemoval(steamId, why) {
    if (keptFriends().has(steamId) || queuedForRemoval.has(steamId) || !isFriend(steamId)) return;
    queuedForRemoval.add(steamId);
    removalQueue.push({ steamId, why });
    if (!removing) removeNext();
}
function removeNext() {
    const next = removalQueue.shift();
    if (!next) {
        removing = false;
        acceptPendingFriends();
        return;
    }
    removing = true;
    queuedForRemoval.delete(next.steamId);
    if (steamReady && isFriend(next.steamId) && !keptFriends().has(next.steamId)) {
        log(`Removing ${next.steamId} from the friends list (${next.why}). ${removalQueue.length} more waiting.`);
        try { user.removeFriend(next.steamId); } catch (err) { log('Steam refused the removal: ' + err.message); }
    }
    setTimeout(removeNext, GAP_BETWEEN_REMOVALS_MS);
}

function acceptPendingFriends() {
    for (const [id, rel] of Object.entries(user.myFriends || {})) {
        if (rel === SteamUser.EFriendRelationship.RequestRecipient) {
            log(`Accepting a waiting friend request from ${id}.`);
            user.addFriend(id);
        }
    }
}

const unfriendTimers = new Map();
function scheduleUnfriend(steamId) {
    if (keptFriends().has(steamId)) return;
    clearTimeout(unfriendTimers.get(steamId));
    unfriendTimers.set(steamId, setTimeout(() => {
        unfriendTimers.delete(steamId);
        queueRemoval(steamId, 'checked 2 minutes ago');
    }, UNFRIEND_AFTER_ANSWER_MS));
}

function sweepFriends() {
    if (!steamReady || friendsSeen === null) return;
    const kept = keptFriends();
    const now = Date.now();
    for (const id of currentFriends()) {
        if (kept.has(id)) continue;
        markSeen(id);
        if (now - friendsSeen.get(id) >= UNFRIEND_UNCHECKED_AFTER_MS) {
            queueRemoval(id, 'on the list for over an hour');
        }
    }
    // Tidy the saved times of people who are no longer friends.
    for (const id of [...friendsSeen.keys()]) {
        if (!isFriend(id) && !queuedForRemoval.has(id)) forgetSeen(id);
    }
}
setInterval(sweepFriends, SWEEP_EVERY_MS).unref();

user.on('friendsList', () => {
    if (friendsSeen === null) loadSeen();
    const firstRun = friendsSeen === null;
    if (firstRun) friendsSeen = new Map();
    const kept = keptFriends();
    const others = currentFriends().filter((id) => !kept.has(id));
    log(`Friends list: ${currentFriends().length} friends. The owner and keep_friends are never removed.`);
    if (firstRun) {
        log(`First start of the new friends clear-out: removing all ${others.length} friends except the kept ones.`);
        for (const id of others) queueRemoval(id, 'first-run clear-out');
        saveSeenSoon();
    } else {
        sweepFriends();
    }
    acceptPendingFriends();
});
user.on('friendRelationship', (sid, rel) => {
    const id = sid.getSteamID64();
    if (rel === SteamUser.EFriendRelationship.RequestRecipient) {
        log(`Friend request from ${id}; accepting.`);
        user.addFriend(sid);
    } else if (rel === SteamUser.EFriendRelationship.Friend) {
        log(`Now Steam friends with ${id}.`);
        markSeen(id);
    } else if (rel === SteamUser.EFriendRelationship.None) {
        forgetSeen(id);
    }
});

// Anything the game servers send that the helper doesn't expect, so a
// screenshot of the window shows what is going on.
csgo.on('debug', (line) => log('Game servers: ' + line));

csgo.on('disconnectedFromGC', (reason) => {
    gcReady = false;
    log(`Lost the CS2 game servers (reason ${reason}). It reconnects by itself.`);
});

// ---------------------------------------------------------------- lookups

// Makes the short answer about one player.
function summarise(steamId, profile) {
    const rankings = [...(profile.rankings || [])];
    if (profile.ranking) rankings.push(profile.ranking);
    let premier = null;
    let premierWins = null;
    for (const r of rankings) {
        if (r && Number(r.rank_type_id) === PREMIER_RANK_TYPE && Number(r.rank_id) > 0) {
            if (premier === null || Number(r.rank_id) > premier) {
                premier = Number(r.rank_id);
                premierWins = Number(r.wins || 0);
            }
        }
    }
    const medals = {};
    const ids = [...((profile.medals && profile.medals.display_items_defidx) || [])];
    if (profile.medals && profile.medals.featured_display_item_defidx) {
        ids.push(profile.medals.featured_display_item_defidx);
    }
    for (const id of ids) {
        const found = coins[String(id)];
        if (found) {
            const [season, colour] = found;
            medals[season] = Math.max(medals[season] || 0, colour);
        }
    }
    return {
        ok: true,
        steamId,
        premier,
        premierWins,
        medals: Object.keys(medals).map((s) => ({ season: Number(s), colour: medals[s] })),
        vacBanned: Boolean(profile.vac_banned),
        level: profile.player_level || null,
    };
}

const cache = new Map();
let queue = Promise.resolve();

// Asks the game's servers about one player.
function askGameServers(steamId) {
    return new Promise((resolve) => {
        if (!gcReady) {
            resolve({ status: 503, body: { ok: false, error: 'not connected to the CS2 game servers yet' } });
            return;
        }
        // Confirmed 29 Sep 2026: the game servers only answer about the
        // helper's own account and its Steam friends, so a stranger gets an
        // immediate "add the helper first" instead of a 12 second wait.
        const ownId = user.steamID ? user.steamID.getSteamID64() : '';
        if (steamId !== ownId && !isFriend(steamId)) {
            log(`${steamId} hasn't added the helper as a Steam friend yet.`);
            resolve({ status: 409, body: { ok: false, notFriend: true, helperSteamId: ownId,
                error: 'the player has not added the helper account as a Steam friend' } });
            return;
        }
        const eventName = 'playersProfile#' + steamId;
        const onProfile = (profile) => {
            clearTimeout(timer);
            const body = summarise(steamId, profile);
            log(`Answer about ${steamId}: Premier ${body.premier === null ? 'none this season' : body.premier}, ${body.medals.length} season medal(s).`);
            scheduleUnfriend(steamId);
            resolve({ status: 200, body });
        };
        const timer = setTimeout(() => {
            csgo.removeListener(eventName, onProfile);
            log(`No answer about ${steamId} after ${ANSWER_TIMEOUT_MS / 1000} seconds.`);
            if (!isFriend(steamId)) {
                resolve({ status: 504, body: { ok: false, notFriend: true,
                    error: 'the player has not added the helper account as a Steam friend' } });
                return;
            }
            resolve({ status: 504, body: { ok: false, error: 'the CS2 game servers did not answer' } });
        }, ANSWER_TIMEOUT_MS);
        csgo.once(eventName, onProfile);
        log(`Asking the game servers about ${steamId} (${isFriend(steamId) ? 'a Steam friend' : 'NOT a Steam friend'})...`);
        if (csgo.requestPlayersProfile(steamId) === false) {
            clearTimeout(timer);
            csgo.removeListener(eventName, onProfile);
            resolve({ status: 400, body: { ok: false, error: 'not a valid Steam account id' } });
            return;
        }
        // The game servers sometimes drop the first question after connecting.
        setTimeout(() => {
            if (csgo.listeners(eventName).includes(onProfile)) {
                log(`No answer yet about ${steamId}, asking again.`);
                csgo.requestPlayersProfile(steamId);
            }
        }, RESEND_AFTER_MS);
    });
}

function lookup(steamId) {
    const hit = cache.get(steamId);
    if (hit && Date.now() - hit.at < CACHE_MS) return Promise.resolve(hit.answer);
    const next = queue.then(async () => {
        const answer = await askGameServers(steamId);
        if (answer.status === 200) cache.set(steamId, { at: Date.now(), answer });
        await new Promise((r) => setTimeout(r, GAP_BETWEEN_ASKS_MS));
        return answer;
    });
    queue = next.catch(() => {});
    return next;
}

// ------------------------------------------------------------- web server

function sameSecret(a, b) {
    const x = Buffer.from(String(a));
    const y = Buffer.from(String(b));
    return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function reply(res, status, body) {
    const text = JSON.stringify(body);
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(text);
}

const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://helper');
    if (req.method === 'GET' && url.pathname === '/v1/health') {
        reply(res, 200, { ok: true, steam: steamReady, gameServers: gcReady, medalsKnown: Object.keys(coins).length,
            helperSteamId: user.steamID ? user.steamID.getSteamID64() : null });
        return;
    }
    if (req.method === 'GET' && url.pathname === '/v1/profile') {
        const auth = req.headers.authorization || '';
        const presented = auth.startsWith('Bearer ') ? auth.slice(7) : '';
        if (!sameSecret(presented, cfg.token)) {
            log(`Refused a request from ${req.socket.remoteAddress}: wrong or missing password.`);
            reply(res, 401, { ok: false, error: 'unauthorised' });
            return;
        }
        const steamId = url.searchParams.get('steamId') || '';
        if (!/^7656119\d{10}$/.test(steamId)) {
            reply(res, 400, { ok: false, error: 'steamId must be a 17-digit Steam64 id' });
            return;
        }
        const answer = await lookup(steamId);
        reply(res, answer.status, answer.body);
        return;
    }
    reply(res, 404, { ok: false, error: 'not_found' });
});

module.exports = { summarise, parseCoins, setCoins: (t) => { coins = t; } };

if (require.main === module) {
    // Never fall over: a helper that stops sends every applicant to a mod.
    process.on('uncaughtException', (err) => log('Unexpected problem (still running): ' + (err && err.stack || err)));
    process.on('unhandledRejection', (err) => log('Unexpected problem (still running): ' + (err && err.stack || err)));
    server.listen(Number(cfg.port), '0.0.0.0', () => {
        log(`Rank helper listening on port ${cfg.port}.`);
        log(`Bot password (RANK_HELPER_TOKEN) is in ${CFG_PATH}`);
        refreshCoins();
        signIn();
    });
}
