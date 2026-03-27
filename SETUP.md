# 🚀 Rocket League 3D — Setup & Online Play Guide

## What's Included

- `server.js` — Game server with full physics simulation (60 tick rate)
- `public/index.html` — 3D game client (Three.js)
- `package.json` — Node.js dependencies

---

## ⚡ Quick Start (Local Play)

### 1. Install Node.js
Download from https://nodejs.org (v18+ recommended)

### 2. Install dependencies
```bash
cd rocket-league-3d
npm install
```

### 3. Start the server
```bash
npm start
```

### 4. Open the game
Go to `http://localhost:3000` in your browser

---

## 🌐 Online Multiplayer — Play with Friends

You need to expose your server to the internet. Choose ONE method:

---

### Option A: ngrok (Easiest — No Port Forwarding)

**Step 1:** Install ngrok — https://ngrok.com/download

**Step 2:** Start your game server
```bash
npm start
```

**Step 3:** In a new terminal, expose your server
```bash
ngrok http 3000
```

**Step 4:** You'll see output like:
```
Forwarding  https://abc123.ngrok-free.app -> localhost:3000
```

**Step 5:** Share `https://abc123.ngrok-free.app` with your friends

**Step 6:** Everyone opens that URL in their browser, enters the same Room Code, and clicks Play Now!

> ⚠️ Free ngrok links expire when you close the terminal. Restart ngrok to get a new URL.

---

### Option B: Port Forwarding (Permanent Home Setup)

**Step 1:** Find your local IP
- Windows: `ipconfig` → look for IPv4 Address (e.g., 192.168.1.105)
- Mac/Linux: `ifconfig` or `ip addr`

**Step 2:** Open your router settings (usually http://192.168.1.1 or http://192.168.0.1)

**Step 3:** Find "Port Forwarding" settings

**Step 4:** Add a rule:
- External Port: 3000
- Internal IP: your local IP from Step 1
- Internal Port: 3000
- Protocol: TCP

**Step 5:** Find your public IP at https://whatismyip.com

**Step 6:** Share `http://YOUR_PUBLIC_IP:3000` with friends

---

### Option C: Deploy to a Cloud Server (Best for Permanent Hosting)

**Railway (Free tier available):**
1. Go to https://railway.app
2. Connect your GitHub account
3. Push this project to a GitHub repo
4. Import the repo in Railway → it auto-deploys
5. Railway gives you a public URL like `https://myapp.up.railway.app`

**Render (Free tier available):**
1. Go to https://render.com
2. Create a new Web Service
3. Connect GitHub repo
4. Set Start Command: `node server.js`
5. Set Port: 3000
6. Deploy → get your public URL

**DigitalOcean / VPS:**
```bash
# On your server:
git clone your-repo
cd rocket-league-3d
npm install
# Install PM2 to keep it running:
npm install -g pm2
pm2 start server.js --name rocketleague
pm2 save
```

---

## 🎮 Full Controls Reference

### Movement
| Action | Default Key | Description |
|--------|-------------|-------------|
| Throttle | W | Drive forward |
| Brake / Reverse | S | Brake or reverse |
| Steer Left | A | Turn left |
| Steer Right | D | Turn right |
| Handbrake / Powerslide | X | Power slide around corners |
| Boost | Left Shift | Use boost for extra speed |

### Aerial / Air Control
| Action | Default Key | Description |
|--------|-------------|-------------|
| Pitch Up | ↑ Arrow | Nose up in air |
| Pitch Down | ↓ Arrow | Nose down in air |
| Yaw Left | ← Arrow | Rotate left in air |
| Yaw Right | → Arrow | Rotate right in air |
| Roll Left | Q | Barrel roll left |
| Roll Right | E | Barrel roll right |

### Jump & Dodge
| Action | Default Key | Description |
|--------|-------------|-------------|
| Jump | Space | Jump (press twice for double jump) |
| Dodge | Space (in air) + direction | Press Space mid-air while moving in a direction to dodge |

### Camera
| Action | Default Key | Description |
|--------|-------------|-------------|
| Toggle Camera | V | Switch between Ball Cam / Car Cam / Rear Cam |
| Camera Up | I | Raise camera |
| Camera Down | K | Lower camera |

### Interface
| Action | Default Key | Description |
|--------|-------------|-------------|
| Chat | T | Open chat |
| Tab | Tab | Show detailed scoreboard |
| Reset Position | Delete | Reset your car if stuck |

> **All controls are fully rebindable!** Click "CONTROLS" on the main menu to remap any key.

---

## 🎯 How to Play with Friends

1. **Host starts the server** (any method above)
2. **Everyone opens the game URL** in Chrome/Firefox/Edge
3. **Enter a name and the same Room Code** (e.g., "myroom1")
4. **Choose a team** — game auto-balances teams
5. **Click Play Now** — you're in!

> Multiple rooms are supported! Different room codes = separate matches.

---

## 🏟️ Game Features

- Full 3D arena with stadium lighting
- Physics: boost, jump, double-jump, dodge, aerial control, powerslide
- Ball camera / car camera / rear camera modes
- Boost meter with visual ring indicator
- Speedometer (km/h)
- Minimap showing ball and all players
- Goal detection with visual banner
- In-game team chat
- Player list with boost levels
- Fully customizable keybindings (saved in browser)
- Color-coded teams (Blue vs Orange)
- Boost pad indicators on field
- 60 tick server-side physics

---

## 🛠️ Troubleshooting

**"Cannot connect to server"**
- Make sure `npm start` is running
- Check you're using the correct URL/port
- Check firewall isn't blocking port 3000

**"Game is laggy"**
- Use ngrok or a proper VPS for best experience
- Wired internet connection recommended for hosting

**"Friends can't connect via port forwarding"**
- Double-check your public IP at whatismyip.com
- Make sure the router rule uses TCP protocol
- Some ISPs block incoming connections — use ngrok instead

**"Physics feels off"**
- This is a web-based approximation. For best experience, run on a low-latency connection.
