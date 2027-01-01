# CS:GO Project rank helper: code guide

One small Node program, `rank_helper.js`. It signs in to Steam with an account you give it, asks for a player's Premier rank when the Discord bot wants to know, and answers.

Every file also says at the top what it does, and the bigger functions have a note above them. Three words in capitals have a fixed meaning in the code:

- **UNFINISHED** - not done. The code is commented out, and the note says what is missing.
- **NOT CONNECTED** - it works, but nothing in this release uses it. Most of it was called by our staff screens, which are not in here.
- **NOT USED** - old code that was replaced, kept because a test or another file still mentions it.

Dates in the notes are the day something was made or changed. "Review" means a second person read the change.

Some notes mention a file that is not in this release: our own plans (names in capitals that end in .md) and the scripts for our own servers. You don't need them.

## Where to change common things

| You want to | Go to |
| --- | --- |
| The account and the password between it and the bot | the settings file that the program makes the first time it starts |
| How long an answer is kept | `rank_helper.js`, near the top |
| How it starts with Windows | `INSTALL - run once as administrator.bat` |

Use a Steam account made for this, never your own.

## Every file

Pictures, fonts, other people's code and generated word lists are left out.

### The top folder

| File | What it does |
| --- | --- |
| Fix the settings file - run as administrator.bat | Repairs "operation not permitted" on its settings file. |
| INSTALL - run once as administrator.bat | Sets it up on the VPS, once. |
| package.json | Its two Steam packages. |
| premier_coins.json | Which medal is which season and colour. The helper keeps it fresh. |
| rank_helper.js | Signs in to Steam with a spare account and asks the CS2 servers for a player's Premier rating and medals. |
| Start Rank Helper.bat | Starts it. The window stays open. |
| test.js | Checks the parts of the rank helper that don't need Steam: node test.js. |
