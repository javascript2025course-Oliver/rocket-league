const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

app.use(express.static(path.join(__dirname, 'public')));

// ─── Game Constants ───────────────────────────────────────────────────────────
const ARENA = { W: 82, H: 20, D: 102 };
const BALL_RADIUS = 1.2;
const CAR_HALF = { x: 2, y: 0.6, z: 2.5 };
const BOOST_MAX = 100;
const GRAVITY = -25;
const BALL_FRICTION = 0.985;
const CAR_FRICTION = 0.92;
const TICK_RATE = 60;
const DT = 1 / TICK_RATE;

// ─── Room / State Management ──────────────────────────────────────────────────
const rooms = new Map();

function createBall() {
  return {
    pos: { x: 0, y: BALL_RADIUS + 1, z: 0 },
    vel: { x: 0, y: 0, z: 0 },
    angVel: { x: 0, y: 0, z: 0 }
  };
}

function createRoom(roomId) {
  return {
    id: roomId,
    players: new Map(),
    ball: createBall(),
    score: { blue: 0, orange: 0 },
    gameRunning: false,
    countdown: 0,
    lastTick: Date.now(),
    interval: null
  };
}

function createCar(socketId, team, name) {
  const spawnZ = team === 'blue' ? 25 : -25;
  return {
    id: socketId,
    name: name || 'Player',
    team,
    pos: { x: 0, y: 0.6, z: spawnZ },
    vel: { x: 0, y: 0, z: 0 },
    rot: { x: 0, y: team === 'blue' ? 0 : Math.PI, z: 0 },
    angVel: { x: 0, y: 0, z: 0 },
    boost: 50,
    onGround: true,
    isDodging: false,
    dodgeTimer: 0,
    jumpTimer: 0,
    isFlipping: false,
    flipDir: { x: 0, z: 0 },
    input: {
      throttle: 0, steer: 0, pitch: 0, yaw: 0, roll: 0,
      jump: false, boost: false, handbrake: false, dodge: false,
      dodgeDir: { x: 0, z: 0 }
    },
    jumpsLeft: 2,
    score: { goals: 0, saves: 0, shots: 0, assists: 0 },
    lastTouchBall: false
  };
}

// ─── Physics ──────────────────────────────────────────────────────────────────
function vecLen(v) { return Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z); }
function vecNorm(v) {
  const l = vecLen(v); if (l < 0.0001) return { x: 0, y: 0, z: 0 };
  return { x: v.x / l, y: v.y / l, z: v.z / l };
}
function vecDot(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
function vecAdd(a, b) { return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }; }
function vecSub(a, b) { return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }; }
function vecScale(v, s) { return { x: v.x * s, y: v.y * s, z: v.z * s }; }
function vecClamp(v, max) {
  const l = vecLen(v);
  if (l > max) return vecScale(vecNorm(v), max);
  return v;
}

function eulerToForward(rot) {
  return {
    x: -Math.sin(rot.y) * Math.cos(rot.x),
    y: Math.sin(rot.x),
    z: -Math.cos(rot.y) * Math.cos(rot.x)
  };
}

function eulerToRight(rot) {
  return {
    x: Math.cos(rot.y),
    y: 0,
    z: Math.sin(rot.y)
  };
}

function updateCar(car, dt) {
  const inp = car.input;
  const onGround = car.onGround;

  // ── Rotation ──
  if (onGround) {
    car.rot.y += inp.steer * 2.5 * dt * Math.min(1, Math.abs(vecLen(car.vel)) / 5);
    car.rot.x = 0;
    car.rot.z = 0;
  } else {
    car.rot.x += inp.pitch * 3.5 * dt;
    car.rot.y += inp.yaw * 3.0 * dt;
    car.rot.z += inp.roll * 3.5 * dt;
  }

  const forward = eulerToForward(car.rot);
  const right = eulerToRight(car.rot);

  // ── Throttle / Drive ──
  if (onGround) {
    const throttleForce = inp.throttle * 16;
    car.vel.x += forward.x * throttleForce * dt;
    car.vel.z += forward.z * throttleForce * dt;

    // Handbrake
    if (inp.handbrake) {
      car.vel.x *= 0.88;
      car.vel.z *= 0.88;
    } else {
      car.vel.x *= CAR_FRICTION;
      car.vel.z *= CAR_FRICTION;
    }
  }

  // ── Boost ──
  if (inp.boost && car.boost > 0) {
    const boostForce = 40;
    car.vel.x += forward.x * boostForce * dt;
    car.vel.y += forward.y * boostForce * dt;
    car.vel.z += forward.z * boostForce * dt;
    car.boost = Math.max(0, car.boost - 33.3 * dt);
  }

  // ── Boost Recharge (slow) ──
  if (!inp.boost) {
    car.boost = Math.min(BOOST_MAX, car.boost + 5 * dt);
  }

  // ── Jump ──
  if (inp.jump && car.jumpsLeft > 0) {
    if (onGround || car.jumpsLeft === 2) {
      car.vel.y = 8.5;
      car.jumpsLeft--;
      car.onGround = false;
      car.jumpTimer = 0.2;
      inp.jump = false;
    } else if (car.jumpsLeft === 1 && car.jumpTimer <= 0) {
      // Double jump / dodge
      if (Math.abs(inp.dodgeDir.x) > 0.3 || Math.abs(inp.dodgeDir.z) > 0.3) {
        // Dodge
        const dodgeNorm = vecNorm({ x: inp.dodgeDir.x, y: 0, z: inp.dodgeDir.z });
        const dodgeForward = {
          x: forward.x * dodgeNorm.z + right.x * dodgeNorm.x,
          y: 0,
          z: forward.z * dodgeNorm.z + right.z * dodgeNorm.x
        };
        car.vel.x += dodgeForward.x * 18;
        car.vel.y = 2;
        car.vel.z += dodgeForward.z * 18;
        car.isFlipping = true;
        car.flipDir = dodgeNorm;
        car.dodgeTimer = 0.65;
      } else {
        // Pure double jump
        car.vel.y += 9;
      }
      car.jumpsLeft = 0;
      inp.jump = false;
    }
  }

  if (car.jumpTimer > 0) car.jumpTimer -= dt;

  // ── Dodge animation ──
  if (car.isFlipping) {
    car.rot.x += car.flipDir.z * 8 * dt;
    car.rot.z -= car.flipDir.x * 8 * dt;
    car.dodgeTimer -= dt;
    if (car.dodgeTimer <= 0) car.isFlipping = false;
  }

  // ── Gravity ──
  if (!onGround) {
    car.vel.y += GRAVITY * dt;
  }

  // ── Speed cap ──
  const maxSpeed = inp.boost ? 28 : 23;
  const hSpeed = Math.sqrt(car.vel.x * car.vel.x + car.vel.z * car.vel.z);
  if (hSpeed > maxSpeed) {
    const scale = maxSpeed / hSpeed;
    car.vel.x *= scale;
    car.vel.z *= scale;
  }

  // ── Integrate position ──
  car.pos.x += car.vel.x * dt;
  car.pos.y += car.vel.y * dt;
  car.pos.z += car.vel.z * dt;

  // ── Floor ──
  const floorY = CAR_HALF.y;
  if (car.pos.y <= floorY) {
    car.pos.y = floorY;
    car.vel.y = 0;
    car.onGround = true;
    car.jumpsLeft = 2;
    car.isFlipping = false;
    // Align car upright
    car.rot.x *= 0.85;
    car.rot.z *= 0.85;
  } else {
    car.onGround = false;
  }

  // ── Arena walls ──
  const hw = ARENA.W / 2 - CAR_HALF.x;
  if (car.pos.x > hw) { car.pos.x = hw; car.vel.x *= -0.3; }
  if (car.pos.x < -hw) { car.pos.x = -hw; car.vel.x *= -0.3; }
  const hd = ARENA.D / 2 - CAR_HALF.z;
  if (car.pos.z > hd) { car.pos.z = hd; car.vel.z *= -0.3; }
  if (car.pos.z < -hd) { car.pos.z = -hd; car.vel.z *= -0.3; }

  // ── Ceiling ──
  if (car.pos.y > ARENA.H - CAR_HALF.y) {
    car.pos.y = ARENA.H - CAR_HALF.y;
    car.vel.y = 0;
  }
}

function updateBall(ball, dt) {
  ball.vel.y += GRAVITY * 0.5 * dt;
  ball.vel.x *= BALL_FRICTION;
  ball.vel.z *= BALL_FRICTION;

  ball.pos.x += ball.vel.x * dt;
  ball.pos.y += ball.vel.y * dt;
  ball.pos.z += ball.vel.z * dt;

  // Floor
  if (ball.pos.y < BALL_RADIUS) {
    ball.pos.y = BALL_RADIUS;
    ball.vel.y = Math.abs(ball.vel.y) * 0.62;
    ball.vel.x *= 0.96;
    ball.vel.z *= 0.96;
  }

  // Ceiling
  if (ball.pos.y > ARENA.H - BALL_RADIUS) {
    ball.pos.y = ARENA.H - BALL_RADIUS;
    ball.vel.y = -Math.abs(ball.vel.y) * 0.6;
  }

  // Side walls
  const hw = ARENA.W / 2 - BALL_RADIUS;
  if (Math.abs(ball.pos.x) > hw) {
    ball.pos.x = Math.sign(ball.pos.x) * hw;
    ball.vel.x *= -0.7;
  }

  // Back walls (goals are cut out)
  const hd = ARENA.D / 2 - BALL_RADIUS;
  const goalW = 9, goalH = 6.5;
  if (Math.abs(ball.pos.z) > hd) {
    const inGoal = Math.abs(ball.pos.x) < goalW && ball.pos.y < goalH;
    if (!inGoal) {
      ball.pos.z = Math.sign(ball.pos.z) * hd;
      ball.vel.z *= -0.7;
    }
  }
}

function carBallCollision(car, ball) {
  const diff = vecSub(ball.pos, car.pos);
  const dist = vecLen(diff);
  const minDist = BALL_RADIUS + 2.0;

  if (dist < minDist && dist > 0.01) {
    const norm = vecNorm(diff);
    const relVel = vecSub(ball.vel, car.vel);
    const relVelNorm = vecDot(relVel, norm);

    if (relVelNorm < 0) {
      const impulse = -(1.4) * relVelNorm;
      ball.vel.x -= norm.x * impulse;
      ball.vel.y -= norm.y * impulse;
      ball.vel.z -= norm.z * impulse;

      // Car gets slight knockback
      car.vel.x += norm.x * impulse * 0.05;
      car.vel.z += norm.z * impulse * 0.05;
    }

    // Separate
    const overlap = minDist - dist;
    ball.pos.x += norm.x * overlap * 0.9;
    ball.pos.y += norm.y * overlap * 0.9;
    ball.pos.z += norm.z * overlap * 0.9;

    return true; // touched
  }
  return false;
}

function checkGoal(ball) {
  const hd = ARENA.D / 2;
  const goalW = 8, goalH = 6;
  if (Math.abs(ball.pos.x) < goalW && ball.pos.y < goalH) {
    if (ball.pos.z > hd - 1) return 'blue';   // ball in orange goal → blue scores
    if (ball.pos.z < -hd + 1) return 'orange'; // ball in blue goal → orange scores
  }
  return null;
}

// ─── Game Loop ────────────────────────────────────────────────────────────────
function startGameLoop(room) {
  if (room.interval) clearInterval(room.interval);
  room.gameRunning = true;

  room.interval = setInterval(() => {
    const now = Date.now();
    const dt = Math.min((now - room.lastTick) / 1000, 0.05);
    room.lastTick = now;

    if (room.players.size === 0) {
      clearInterval(room.interval);
      room.gameRunning = false;
      return;
    }

    // Update cars
    for (const [, car] of room.players) {
      updateCar(car, dt);
    }

    // Ball physics
    updateBall(room.ball, dt);

    // Car-ball collisions
    for (const [, car] of room.players) {
      const touched = carBallCollision(car, room.ball);
      if (touched) car.lastTouchBall = true;
      else car.lastTouchBall = false;
    }

    // Goal check
    const scorer = checkGoal(room.ball);
    if (scorer) {
      room.score[scorer]++;

      // Award goal to last toucher
      for (const [, car] of room.players) {
        if (car.lastTouchBall && car.team === scorer) car.score.goals++;
      }

      io.to(room.id).emit('goal', { scorer, score: room.score });

      // Reset
      room.ball = createBall();
      for (const [, car] of room.players) {
        const spawnZ = car.team === 'blue' ? 25 : -25;
        car.pos = { x: 0, y: 0.6, z: spawnZ };
        car.vel = { x: 0, y: 0, z: 0 };
        car.rot = { x: 0, y: car.team === 'blue' ? 0 : Math.PI, z: 0 };
        car.boost = 50;
      }
    }

    // Broadcast state
    const state = {
      ball: room.ball,
      players: {},
      score: room.score
    };
    for (const [id, car] of room.players) {
      state.players[id] = {
        pos: car.pos, vel: car.vel, rot: car.rot,
        boost: car.boost, team: car.team, name: car.name,
        onGround: car.onGround, isFlipping: car.isFlipping, score: car.score
      };
    }
    io.to(room.id).emit('state', state);

  }, 1000 / TICK_RATE);
}

// ─── Socket Events ────────────────────────────────────────────────────────────
io.on('connection', (socket) => {
  console.log('Connected:', socket.id);

  socket.on('join', ({ roomId, team, name }) => {
    if (!rooms.has(roomId)) rooms.set(roomId, createRoom(roomId));
    const room = rooms.get(roomId);

    // Auto-assign team for balance
    let assignedTeam = team;
    if (!assignedTeam) {
      const blues = [...room.players.values()].filter(p => p.team === 'blue').length;
      const oranges = [...room.players.values()].filter(p => p.team === 'orange').length;
      assignedTeam = blues <= oranges ? 'blue' : 'orange';
    }

    const car = createCar(socket.id, assignedTeam, name || socket.id.slice(0, 6));
    room.players.set(socket.id, car);
    socket.join(roomId);
    socket.roomId = roomId;

    socket.emit('joined', {
      playerId: socket.id, team: assignedTeam,
      score: room.score, ball: room.ball,
      players: Object.fromEntries([...room.players.entries()].map(([id, c]) => [id, {
        pos: c.pos, rot: c.rot, team: c.team, name: c.name, boost: c.boost, score: c.score
      }]))
    });

    socket.to(roomId).emit('playerJoined', {
      id: socket.id, team: assignedTeam, name: car.name,
      pos: car.pos, rot: car.rot
    });

    if (!room.gameRunning) startGameLoop(room);
  });

  socket.on('input', (input) => {
    const room = rooms.get(socket.roomId);
    if (!room) return;
    const car = room.players.get(socket.id);
    if (!car) return;
    car.input = { ...car.input, ...input };
  });

  socket.on('chat', (msg) => {
    const room = rooms.get(socket.roomId);
    if (!room) return;
    const car = room.players.get(socket.id);
    const name = car ? car.name : 'Unknown';
    io.to(socket.roomId).emit('chat', { name, msg: String(msg).slice(0, 120) });
  });

  socket.on('disconnect', () => {
    const room = rooms.get(socket.roomId);
    if (!room) return;
    room.players.delete(socket.id);
    io.to(socket.roomId).emit('playerLeft', socket.id);
    if (room.players.size === 0) {
      clearInterval(room.interval);
      rooms.delete(socket.roomId);
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`🚀 Rocket League server running on http://localhost:${PORT}`));
