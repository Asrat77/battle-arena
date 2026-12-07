# Train the Gebeta bot on a Windows laptop (plain-language guide)

You will run a few commands. Most of the time is waiting. Nothing here can damage your computer or the game: the program only reads this repo and writes into one folder, `~/gebeta-rl`.

**What you need:** a Windows laptop with an Nvidia graphics card (the RTX 4050 is perfect), about 15 GB free disk space, internet, and a power cable. You do not need to understand any of it.

## Once: get Ubuntu inside Windows (about 20 minutes)

1. Install the newest Nvidia driver for Windows (GeForce Experience, or nvidia.com/drivers). Restart.
2. Open **PowerShell as administrator** and run: `wsl --install -d Ubuntu`. Restart when asked, then open the **Ubuntu** app and make a username and password. If WSL was already installed, run `wsl --update` instead.
3. In Ubuntu, type `nvidia-smi` and press Enter. A table showing your graphics card means it works. If it says "command not found" or an error, stop here and send a screenshot.
4. Install the basic tools (copy and paste, enter your password when asked):

   ```
   sudo apt update && sudo apt install -y build-essential clang git curl unzip ccache libomp-dev libgl1-mesa-dev tmux
   ```
5. Install Nvidia's CUDA toolkit for WSL. Go to https://developer.nvidia.com/cuda-downloads and choose **Linux, x86_64, WSL-Ubuntu, 2.0, deb (network)**. The page shows a few commands: copy them into Ubuntu one by one. The last one is `sudo apt-get -y install cuda-toolkit-12-x` (the page shows the exact name). **Do not install a Linux graphics driver**, only the toolkit. Then also run: `sudo apt install -y libnccl2 libnccl-dev`
6. Add CUDA to your path, then reopen Ubuntu:

   ```
   echo 'export PATH=/usr/local/cuda/bin:$PATH' >> ~/.bashrc
   ```

## Get the code

```
git clone https://github.com/Asrat77/battle-arena.git
cd battle-arena/rl/gebeta
./run.sh check
```

`check` only looks at your computer. If something is missing it prints a numbered list of what to fix and the exact command. Fix, run `./run.sh check` again, repeat until it says **All checks passed**.

## Step 1: the 30 minute test

```
tmux new -s gebeta
./run.sh smoke
```

(`tmux` keeps the run alive if you close the window. To come back later: open Ubuntu and type `tmux attach -t gebeta`.)

The first time it spends 5 to 15 minutes **building**, then trains for about 30 minutes and prints a line every minute, like:

```
[22:41:07]  12 min | 410.3M steps played | ~570000 steps/sec | 24 checkpoints saved
```

At the end it plays thousands of games and prints a score table. A good result looks like `vs random win rate: 0.95` or higher. Then it tells you which file to send back (a `.tar.gz`, in `~/gebeta-rl/out/`). In Windows you can find it by typing `\\wsl$\Ubuntu\home\<your-ubuntu-name>\gebeta-rl\out` in the File Explorer address bar.

**If the build fails:** it prints the last lines and saves the full log in `~/gebeta-rl/out/…/build.log`. Send that log. This is the most likely place for a hiccup (the setup has not been tried on WSL2 before).

## Step 2: the overnight run

Only after the test worked:

```
./run.sh full
```

It trains for 8 hours (use `./run.sh full --hours 4` for a shorter run), then scores itself and packs the result. Before you go to bed:

- Plug in the charger. In Windows: Settings, System, Power, set "Screen and sleep" to **Never** while plugged in.
- Keep the Ubuntu window open (or use `tmux` as above). You can close the laptop lid only if Windows is set to do nothing on lid close.
- Expect the fans to be loud.

Press **Ctrl-C once** any time to stop early; it still scores what it has saved. Send back the `.tar.gz` it prints at the end.

## Optional: self-play

`./run.sh smoke --selfplay` or `./run.sh full --selfplay` trains the bot against copies of itself instead of the scripted opponents. Try it only after a normal run worked, and send its result separately.

## What the numbers mean

The score table is the share of games the trained player wins (a draw counts half). 0.5 means even. "random" plays any legal move, "greedy" grabs the best immediate seeds, "easy" is the game's easy bot. The later benchmark against the real game bots happens on our side.
