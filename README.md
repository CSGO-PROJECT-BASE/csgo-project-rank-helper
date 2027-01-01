# CS:GO Project rank helper

CS:GO Project is CS:GO as if it had never stopped being worked on: our own launcher with matchmaking, our own game coordinator, a server plugin, a Discord bot and a website.

This part is a small helper for the Discord bot. It signs in to Steam with a spare account and asks the CS2 game servers for a player's Premier rating and season medals, so the bot can check a new member's rank.

**New to the code? Start with CODE GUIDE.md.** It says how this part is built up, where to change the common things, and what every file does.

## Thank you

Whether you played one match with us or hundreds, thank you. We wanted to make CS:GO as if it had never stopped being worked on. For a few months, with you lot, we got to find out what that looks like.

- **Everyone who played.** You gave your evenings to a game that was still being built, and you told us what was broken.
- **Our staff, past and present.** You answered the tickets, read the appeals, tested things late at night, and got very little for it.
- **BreeL**, for making a video about us when nobody had asked and nobody had paid. Those were the busiest days we ever had. Спасибо, BreeL!
- **Everyone who donated.** You helped cover the costs and kept the servers on for everybody else.
- **The people whose work this stands on.** They are named further down this page.

If we ever let you down or upset you, sorry.

## If you use any of this code

You are welcome to use it. There are two things we ask for.

**1. Say where it came from.** If you use any of our code, your app, your game or your website must have a section that people can find, which says that it was used from [our GitHub](https://github.com/CSGO-PROJECT-BASE) and thanks Eibson and Diah for it. For example:

> Parts of this project come from the CS:GO Project GitHub. Thank you to Eibson and Diah.

Put this link next to it: https://github.com/CSGO-PROJECT-BASE

**2. One percent for veterans.** The code is free to use, and that includes using it commercially. If you receive payments or donations, you must donate 1% of the income that uses our code to any UK veterans charity. You pick the charity.

The full wording is in TERMS.md.

## What you need

- Windows and Node.js 18 or newer
- A spare Steam account that has CS2 in its library. Never use your own.

## Building it and setting it up

1. Right-click `INSTALL - run once as administrator.bat` and choose Run as administrator.
2. Double-click `Start Rank Helper.bat` and sign in with the spare account.
3. Open `rank_helper.cfg` and copy the token into the bot's `.env` as `RANK_HELPER_TOKEN`.

Keep `rank_helper.cfg` private. It holds the bot's password and the Steam sign-in.

Players have to add the helper as a Steam friend so it can see their rank. It takes them off again by itself. To keep somebody for good, add a line to `rank_helper.cfg` like `keep_friends=76561190000000001`.

If it stops with "operation not permitted", close it and run `Fix the settings file - run as administrator.bat` as administrator.

`node test.js` checks the parts that do not need Steam.

## Other people's work in here

- [steam-user](https://github.com/DoctorMcKay/node-steam-user) by Alexander Corn (DoctorMcKay) and the other packages named in `package.json`, each with its own licence

## What is not in here

- **Valve's files.** You need your own copy of CS:GO from Steam. No game files, maps, models, sounds or pictures from Valve are included.
- **Settings and passwords.** Everything that belonged to our own servers was taken out. Where you see `example.com`, `127.0.0.1`, `YOUR_SERVER_ID` or a number such as `100000000000000001`, put your own in.
- **Our pictures.** The logos and screenshots are plain placeholders with the same names and sizes. Swap in your own.
- **Some of our features.** A few things we worked hard on are held back. Nothing was held back from this part.

We are not looking after this code any more, so there is no support and there will be no updates.

## The other parts

Each part is its own project. Put them next to each other in one folder, with these names, because some of them look for each other.

| Part | What it is |
|---|---|
| [csgo-project](https://github.com/CSGO-PROJECT-BASE/csgo-project) | The front page |
| [csgo-project-launcher](https://github.com/CSGO-PROJECT-BASE/csgo-project-launcher) | The app players open, and the host program that runs the community |
| [csgo-project-gc](https://github.com/CSGO-PROJECT-BASE/csgo-project-gc) | The game coordinator: items, cases, skins, stickers, charms and most of the changes inside the game |
| [csgo-project-game-files](https://github.com/CSGO-PROJECT-BASE/csgo-project-game-files) | Our changes to the game folder: the menus, what each DLL does, and what we found out |
| [csgo-project-server-plugin](https://github.com/CSGO-PROJECT-BASE/csgo-project-server-plugin) | The game server plugin, with Honour Duels and Ghost Hunt |
| [csgo-project-website](https://github.com/CSGO-PROJECT-BASE/csgo-project-website) | The website |
| [csgo-project-discord-bot](https://github.com/CSGO-PROJECT-BASE/csgo-project-discord-bot) | The Discord bot |
| [csgo-project-installer](https://github.com/CSGO-PROJECT-BASE/csgo-project-installer) | The installer and updater |
| [csgo-project-manifest-builder](https://github.com/CSGO-PROJECT-BASE/csgo-project-manifest-builder) | The tool that puts a new update out |
| [csgo-project-rank-helper](https://github.com/CSGO-PROJECT-BASE/csgo-project-rank-helper) | The helper that reads a player's Premier rank for the Discord bot |
| [csgo-project-recording-reader](https://github.com/CSGO-PROJECT-BASE/csgo-project-recording-reader) | The tool that reads match recordings for the stats, clips and replays |

