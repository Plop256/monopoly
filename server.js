const express = require("express");
const http = require("http");
const path = require("path");
const crypto = require("crypto");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "*" }
});

app.use(express.static(path.join(__dirname, "public")));

app.get("/health", (_req, res) => {
  res.json({ ok: true, rooms: rooms.size });
});

// ==============================
// Board & Rules (Server Source of Truth)
// ==============================
const DENOMS = [10000, 5000, 2000, 1000, 500, 200, 100, 50, 10];

const GROUPS = {
  brown: { name: "东南亚组", color: "#8d5524", houseCost: 500 },
  sky: { name: "南欧人文组", color: "#0284c7", houseCost: 600 },
  pink: { name: "亚洲都会组", color: "#db2777", houseCost: 800 },
  orange: { name: "南美大洋组", color: "#ea580c", houseCost: 1000 },
  red: { name: "西欧名城组", color: "#dc2626", houseCost: 1200 },
  blue: { name: "顶级地标组", color: "#1d4ed8", houseCost: 1600 },
  station: { name: "国际机场", color: "#334155", houseCost: 0 }
};

const BOARD = [
  { id: 0, type: "go", name: "起点", sub: "经过 +2000", icon: "🏁", r: 7, c: 7 },
  { id: 1, type: "prop", group: "brown", name: "曼谷大皇宫", price: 600, rents: [60, 200, 500, 900, 1400, 2000], r: 7, c: 6 },
  { id: 2, type: "chest", name: "命运", icon: "📦", r: 7, c: 5 },
  { id: 3, type: "prop", group: "brown", name: "巴厘岛", price: 650, rents: [70, 220, 550, 950, 1500, 2100], r: 7, c: 4 },
  { id: 4, type: "tax", name: "环球签证税", amount: 1500, icon: "🛂", r: 7, c: 3 },
  { id: 5, type: "prop", group: "station", name: "希思罗机场", price: 2000, rents: [500, 1000], icon: "✈️", r: 7, c: 2 },
  { id: 6, type: "jail", name: "监狱", sub: "探监 / 服刑", icon: "⛓", r: 7, c: 1 },

  { id: 7, type: "prop", group: "sky", name: "雅典卫城", price: 1000, rents: [100, 350, 800, 1400, 2000, 2800], r: 6, c: 1 },
  { id: 8, type: "chance", name: "机会", icon: "❓", r: 5, c: 1 },
  { id: 9, type: "prop", group: "sky", name: "罗马斗兽场", price: 1200, rents: [120, 400, 950, 1600, 2300, 3200], r: 4, c: 1 },
  { id: 10, type: "prop", group: "pink", name: "首尔明洞", price: 1400, rents: [140, 450, 1100, 1900, 2700, 3700], r: 3, c: 1 },
  { id: 11, type: "prop", group: "pink", name: "新加坡滨海湾", price: 1600, rents: [160, 500, 1250, 2100, 3000, 4000], r: 2, c: 1 },

  { id: 12, type: "parking", name: "免费停车", sub: "休息 / 领奖池", icon: "🅿️", r: 1, c: 1 },
  { id: 13, type: "prop", group: "orange", name: "里约热内卢", price: 1800, rents: [180, 600, 1400, 2400, 3400, 4500], r: 1, c: 2 },
  { id: 14, type: "chance", name: "机会", icon: "❓", r: 1, c: 3 },
  { id: 15, type: "prop", group: "orange", name: "悉尼歌剧院", price: 2000, rents: [200, 700, 1600, 2700, 3800, 5000], r: 1, c: 4 },
  { id: 16, type: "prop", group: "station", name: "羽田机场", price: 2000, rents: [500, 1000], icon: "✈️", r: 1, c: 5 },
  { id: 17, type: "prop", group: "red", name: "伦敦大本钟", price: 2200, rents: [220, 800, 1800, 3000, 4200, 5500], r: 1, c: 6 },
  { id: 18, type: "gotojail", name: "去监狱", sub: "直接入狱", icon: "🚓", r: 1, c: 7 },

  { id: 19, type: "prop", group: "red", name: "巴黎埃菲尔", price: 2400, rents: [240, 850, 2000, 3300, 4600, 6000], r: 2, c: 7 },
  { id: 20, type: "chest", name: "命运", icon: "📦", r: 3, c: 7 },
  { id: 21, type: "prop", group: "blue", name: "东京银座", price: 3200, rents: [350, 1200, 2600, 4200, 5800, 7500], r: 4, c: 7 },
  { id: 22, type: "tax", name: "机场关税", amount: 1000, icon: "💎", r: 5, c: 7 },
  { id: 23, type: "prop", group: "blue", name: "纽约曼哈顿", price: 4000, rents: [500, 1600, 3400, 5400, 7200, 9500], r: 6, c: 7 }
];

const CHANCE_CARDS = [
  { text: "跨国股票分红到账，银行发放 1,500！", type: "money", amount: 1500 },
  { text: "搭乘环球航班回到起点，领取 2,000 补贴！", type: "moveTo", target: 0, collectGo: true },
  { text: "行李查出违禁品，立即前往监狱！", type: "jail" },
  { text: "获得「外交免罪出狱卡」一张，可保留使用。", type: "jailCard" },
  { text: "航班延误改签，向后退 3 步。", type: "moveRel", steps: -3 },
  { text: "全球物业例行修缮：每栋房子 300，每座酒店 800。", type: "repairs", perHouse: 300, perHotel: 800 },
  { text: "直飞东京银座（若经过起点可领 2,000）。", type: "moveTo", target: 21, collectGo: true },
  { text: "荣获环球商业领袖，每位在场玩家向你支付 300。", type: "fromAll", amount: 300 },
  { text: "超速违章罚款 500（计入奖池）。", type: "tax", amount: 500 },
  { text: "头等舱免费升舱，向前再进 2 步。", type: "moveRel", steps: 2 },
  { text: "直飞巴黎埃菲尔（若经过起点可领 2,000）。", type: "moveTo", target: 19, collectGo: true },
  { text: "海外投资大赚一笔，领取 5,000 巨奖！", type: "money", amount: 5000 },
  { text: "护照加急续签费用 200（计入奖池）。", type: "tax", amount: 200 },
  { text: "直飞曼谷大皇宫（若经过起点可领 2,000）。", type: "moveTo", target: 1, collectGo: true },
  { text: "机场退税窗口秒退 50，虽然不多也是运气！", type: "money", amount: 50 }
];

const CHEST_CARDS = [
  { text: "环球退税成功，领取 1,000。", type: "money", amount: 1000 },
  { text: "海外医疗账单：支付 800（计入奖池）。", type: "tax", amount: 800 },
  { text: "继承一笔海外遗产，获得 2,000！", type: "money", amount: 2000 },
  { text: "获得「免罪出狱卡」一张，可保留使用。", type: "jailCard" },
  { text: "请全场旅伴喝咖啡，向每位玩家支付 200。", type: "toAll", amount: 200 },
  { text: "前往免费停车，顺便看看奖池。", type: "moveTo", target: 12, collectGo: false },
  { text: "国际理财收益到期，领取 1,200。", type: "money", amount: 1200 },
  { text: "签证过期被遣返，立即前往监狱！", type: "jail" },
  { text: "酒店翻新升级费：每栋房子 200，每座酒店 600。", type: "repairs", perHouse: 200, perHotel: 600 },
  { text: "中了免税店抽奖，获得 600。", type: "money", amount: 600 },
  { text: "捡到一枚绝版纪念币，兑换 100。", type: "money", amount: 100 },
  { text: "参与慈善拍卖，捐出 500（计入奖池）。", type: "tax", amount: 500 },
  { text: "赢得世界旅游摄影大赛一等奖，获得 10,000 大奖！", type: "money", amount: 10000 },
  { text: "行李托运超重费：支付 150（计入奖池）。", type: "tax", amount: 150 },
  { text: "找回口袋里的零钱 10。", type: "money", amount: 10 }
];

const SEAT_PRESETS = [
  { color: "#ef4444", icon: "🚗" },
  { color: "#3b82f6", icon: "🚢" },
  { color: "#10b981", icon: "✈️" },
  { color: "#f59e0b", icon: "🚀" }
];

const ALLOWED_EMOJIS = ["😂", "😭", "🔥", "🤑", "🎉", "👏", "😱", "😎"];
const rooms = new Map();

function makeRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  do {
    code = "";
    for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
  } while (rooms.has(code));
  return code;
}

function makeToken() {
  return crypto.randomBytes(12).toString("hex");
}

function fmtMoney(n) {
  return Number(n).toLocaleString("zh-CN");
}

function sanitizeName(str, fallback) {
  const s = String(str || "").trim().slice(0, 10);
  return s || fallback;
}

function createEmptyProperties() {
  const props = {};
  for (const t of BOARD) {
    if (t.type === "prop") props[t.id] = { owner: null, houses: 0, mortgaged: false };
  }
  return props;
}

function createRoom(hostName, startCash, freeParkingMode, turnSeconds) {
  const code = makeRoomCode();
  const room = {
    code,
    status: "lobby",
    startCash: [10000, 15000, 20000, 30000].includes(Number(startCash)) ? Number(startCash) : 15000,
    freeParkingMode: freeParkingMode === "rest" ? "rest" : "pot",
    turnSeconds: [0, 30, 60].includes(Number(turnSeconds)) ? Number(turnSeconds) : 0,
    turnDeadline: null,
    players: [],
    properties: createEmptyProperties(),
    currentIdx: 0,
    round: 1,
    pot: 0,
    dice: [1, 1],
    doublesCount: 0,
    phase: "idle", // idle | decision | endTurn
    pendingTileId: null,
    pendingTrade: null, // { id, fromId, toId, offerCash, offerTiles, requestCash, requestTiles }
    mustRollAgain: false,
    lastCard: null,
    rankings: null,
    logs: [],
    chat: [],
    aiTimer: null,
    turnTimer: null,
    updatedAt: Date.now()
  };

  const token = makeToken();
  room.players.push({
    id: 0,
    name: sanitizeName(hostName, "房主"),
    color: SEAT_PRESETS[0].color,
    icon: SEAT_PRESETS[0].icon,
    isAI: false,
    isHost: true,
    connected: true,
    token,
    socketId: null,
    cash: room.startCash,
    pos: 0,
    inJail: false,
    jailTurns: 0,
    jailCards: 0,
    bankrupt: false
  });

  rooms.set(code, room);
  return { room, player: room.players[0] };
}

function addLog(room, msg) {
  room.logs.unshift({ msg, round: room.round, ts: Date.now() });
  if (room.logs.length > 70) room.logs.pop();
}

function ownsFullGroup(room, playerId, group) {
  if (!group || group === "station") return false;
  return BOARD.filter((t) => t.group === group).every(
    (t) => room.properties[t.id].owner === playerId && !room.properties[t.id].mortgaged
  );
}

function countOwnedStations(room, playerId) {
  return BOARD.filter(
    (t) => t.group === "station" && room.properties[t.id].owner === playerId && !room.properties[t.id].mortgaged
  ).length;
}

function calcRent(room, tile) {
  const prop = room.properties[tile.id];
  if (!prop || prop.owner === null || prop.mortgaged) return 0;
  if (tile.group === "station") {
    return countOwnedStations(room, prop.owner) === 2 ? tile.rents[1] : tile.rents[0];
  }
  if (prop.houses > 0) return tile.rents[prop.houses];
  const base = tile.rents[0];
  return ownsFullGroup(room, prop.owner, tile.group) ? base * 2 : base;
}

function calcNetWorth(room, player) {
  let total = player.cash;
  for (const tile of BOARD) {
    if (tile.type !== "prop") continue;
    const prop = room.properties[tile.id];
    if (prop.owner === player.id) {
      total += prop.mortgaged ? Math.floor(tile.price * 0.5) : tile.price;
      if (prop.houses > 0) total += prop.houses * GROUPS[tile.group].houseCost;
    }
  }
  return total;
}

function alivePlayers(room) {
  return room.players.filter((p) => !p.bankrupt);
}

function currentPlayer(room) {
  return room.players[room.currentIdx];
}

function publicState(room) {
  return {
    code: room.code,
    status: room.status,
    startCash: room.startCash,
    freeParkingMode: room.freeParkingMode,
    turnSeconds: room.turnSeconds,
    turnDeadline: room.turnDeadline,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      icon: p.icon,
      isAI: p.isAI,
      isHost: p.isHost,
      connected: p.connected,
      cash: p.cash,
      pos: p.pos,
      inJail: p.inJail,
      jailTurns: p.jailTurns,
      jailCards: p.jailCards,
      bankrupt: p.bankrupt,
      netWorth: calcNetWorth(room, p)
    })),
    properties: room.properties,
    currentIdx: room.currentIdx,
    round: room.round,
    pot: room.pot,
    dice: room.dice,
    phase: room.phase,
    pendingTileId: room.pendingTileId,
    pendingTrade: room.pendingTrade,
    mustRollAgain: room.mustRollAgain,
    lastCard: room.lastCard,
    rankings: room.rankings,
    logs: room.logs,
    chat: room.chat
  };
}

function broadcastRoom(room, eventName = null, payload = null) {
  room.updatedAt = Date.now();
  io.to(room.code).emit("room:state", publicState(room));
  if (eventName) {
    io.to(room.code).emit(eventName, payload);
  }
}

function emitFx(room, payload) {
  io.to(room.code).emit("game:fx", payload);
}

function getSocketContext(socket) {
  const { roomCode, playerId } = socket.data || {};
  if (!roomCode || playerId === undefined) return null;
  const room = rooms.get(roomCode);
  if (!room) return null;
  const player = room.players.find((p) => p.id === playerId);
  if (!player) return null;
  return { room, player };
}

function resetTurnTimer(room) {
  clearTimeout(room.turnTimer);
  room.turnDeadline = null;
  if (room.status !== "playing" || !room.turnSeconds) return;
  const p = currentPlayer(room);
  if (!p || p.isAI || p.bankrupt) return;

  room.turnDeadline = Date.now() + room.turnSeconds * 1000;
  room.turnTimer = setTimeout(() => {
    if (room.status !== "playing") return;
    const active = currentPlayer(room);
    if (!active || active.isAI || active.bankrupt) return;
    if (room.phase === "idle") {
      addLog(room, `⏱ ${active.name} 超时，系统自动代掷骰子。`);
      performRoll(room, active);
    } else if (room.phase === "decision") {
      addLog(room, `⏱ ${active.name} 超时，系统自动跳过购买。`);
      performSkip(room, active);
    } else if (room.phase === "endTurn") {
      if (room.mustRollAgain) {
        room.phase = "idle";
        performRoll(room, active);
      } else {
        addLog(room, `⏱ ${active.name} 超时，自动结束回合。`);
        advanceTurn(room);
      }
    }
  }, room.turnSeconds * 1000);
}

function autoLiquidate(room, player) {
  if (player.cash >= 0) return;
  const owned = BOARD.filter((t) => t.type === "prop" && room.properties[t.id].owner === player.id);
  for (const t of owned) {
    const prop = room.properties[t.id];
    while (prop.houses > 0 && player.cash < 0) {
      prop.houses -= 1;
      const gain = Math.floor(GROUPS[t.group].houseCost * 0.5);
      player.cash += gain;
      addLog(room, `${player.name} 自动变卖【${t.name}】建筑，收回 ${fmtMoney(gain)}。`);
    }
  }
  for (const t of owned) {
    const prop = room.properties[t.id];
    if (!prop.mortgaged && prop.houses === 0 && player.cash < 0) {
      prop.mortgaged = true;
      const gain = Math.floor(t.price * 0.5);
      player.cash += gain;
      addLog(room, `${player.name} 自动抵押【${t.name}】，筹集 ${fmtMoney(gain)}。`);
    }
  }
}

function declareBankruptcy(room, player, creditor = null) {
  player.bankrupt = true;
  player.cash = 0;
  for (const t of BOARD) {
    if (t.type !== "prop") continue;
    const prop = room.properties[t.id];
    if (prop.owner === player.id) {
      if (creditor && !creditor.bankrupt) {
        prop.owner = creditor.id;
      } else {
        prop.owner = null;
        prop.houses = 0;
        prop.mortgaged = false;
      }
    }
  }
  if (room.pendingTrade && (room.pendingTrade.fromId === player.id || room.pendingTrade.toId === player.id)) {
    room.pendingTrade = null;
  }
  addLog(room, `💥 ${player.name} 资金链断裂，宣告破产！`);
  emitFx(room, { type: "jail", playerId: player.id });
  checkVictory(room, false);
}

function chargePlayer(room, player, amount, creditor = null, addToPot = false) {
  player.cash -= amount;
  emitFx(room, { type: "delta", playerId: player.id, amount: -amount });
  if (creditor) {
    creditor.cash += amount;
    emitFx(room, { type: "delta", playerId: creditor.id, amount: +amount });
  } else if (addToPot && room.freeParkingMode === "pot") {
    room.pot += amount;
  }
  if (player.cash < 0) autoLiquidate(room, player);
  if (player.cash < 0) declareBankruptcy(room, player, creditor);
}

function checkVictory(room, force = false) {
  const alive = alivePlayers(room);
  if (!force && alive.length > 1) return false;
  clearTimeout(room.aiTimer);
  clearTimeout(room.turnTimer);
  room.turnDeadline = null;
  room.status = "gameover";
  room.phase = "idle";
  room.rankings = [...room.players]
    .sort((a, b) => {
      if (a.bankrupt !== b.bankrupt) return a.bankrupt ? 1 : -1;
      return calcNetWorth(room, b) - calcNetWorth(room, a);
    })
    .map((p) => ({
      id: p.id,
      name: p.name,
      icon: p.icon,
      color: p.color,
      bankrupt: p.bankrupt,
      netWorth: calcNetWorth(room, p)
    }));
  addLog(room, `🏆 游戏结束！冠军是 ${room.rankings[0].name}！`);
  emitFx(room, { type: "win" });
  return true;
}

function sendToJail(room, player) {
  player.pos = 6;
  player.inJail = true;
  player.jailTurns = 0;
  room.doublesCount = 0;
  room.mustRollAgain = false;
  emitFx(room, { type: "jail", playerId: player.id });
}

function movePlayer(room, player, steps) {
  const dir = steps >= 0 ? 1 : -1;
  const count = Math.abs(steps);
  for (let i = 0; i < count; i++) {
    const next = (player.pos + dir + BOARD.length) % BOARD.length;
    if (dir === 1 && next === 0) {
      player.cash += 2000;
      addLog(room, `${player.name} 经过起点，领取 ¥2,000！`);
      emitFx(room, { type: "delta", playerId: player.id, amount: 2000 });
    }
    player.pos = next;
  }
}

function scheduleAI(room, delay = 900) {
  clearTimeout(room.aiTimer);
  if (room.status !== "playing") return;
  const p = currentPlayer(room);
  if (!p || p.bankrupt || !p.isAI) return;

  room.aiTimer = setTimeout(() => {
    if (room.status !== "playing") return;
    const active = currentPlayer(room);
    if (!active || !active.isAI || active.bankrupt) return;

    if (room.phase === "idle") {
      if (active.inJail && active.jailCards > 0) {
        active.jailCards -= 1;
        active.inJail = false;
        active.jailTurns = 0;
        addLog(room, `${active.name} 使用出狱卡重获自由！`);
      } else if (active.inJail && active.cash >= 2500) {
        active.cash -= 500;
        if (room.freeParkingMode === "pot") room.pot += 500;
        active.inJail = false;
        active.jailTurns = 0;
        addLog(room, `${active.name} 交纳 ¥500 保释金出狱。`);
      }
      performRoll(room, active);
    } else if (room.phase === "decision") {
      const tile = BOARD[room.pendingTileId];
      const keepBuffer = tile.price <= 1200 ? 400 : 1200;
      if (active.cash >= tile.price + keepBuffer) {
        performBuy(room, active);
      } else {
        performSkip(room, active);
      }
    } else if (room.phase === "endTurn") {
      for (const tile of BOARD) {
        if (tile.type !== "prop" || tile.group === "station") continue;
        const prop = room.properties[tile.id];
        if (prop.owner !== active.id || prop.mortgaged || prop.houses >= 5) continue;
        if (!ownsFullGroup(room, active.id, tile.group)) continue;
        const cost = GROUPS[tile.group].houseCost;
        if (active.cash >= cost + 2200) {
          active.cash -= cost;
          prop.houses += 1;
          addLog(room, `${active.name} 在【${tile.name}】建房升级，花费 ${fmtMoney(cost)}。`);
          emitFx(room, { type: "build", playerId: active.id, tileId: tile.id });
        }
      }
      if (room.mustRollAgain) {
        room.phase = "idle";
        performRoll(room, active);
      } else {
        advanceTurn(room);
      }
    }
  }, delay);
}

function finishLanding(room) {
  if (room.status !== "playing") {
    broadcastRoom(room);
    return;
  }
  const p = currentPlayer(room);
  if (p.bankrupt) {
    advanceTurn(room);
    return;
  }
  room.phase = "endTurn";
  resetTurnTimer(room);
  broadcastRoom(room);
  scheduleAI(room, 950);
}

function resolveLanding(room, player) {
  if (room.status !== "playing" || player.bankrupt) return;
  const tile = BOARD[player.pos];

  if (tile.type === "go") {
    finishLanding(room);
    return;
  }
  if (tile.type === "jail") {
    addLog(room, `${player.name} 路过监狱探监。`);
    finishLanding(room);
    return;
  }
  if (tile.type === "gotojail") {
    addLog(room, `${player.name} 踩到「去监狱」，直接入狱！`);
    sendToJail(room, player);
    finishLanding(room);
    return;
  }
  if (tile.type === "parking") {
    if (room.freeParkingMode === "pot" && room.pot > 0) {
      const prize = room.pot;
      room.pot = 0;
      player.cash += prize;
      addLog(room, `${player.name} 在免费停车领走奖池 ${fmtMoney(prize)}！`);
      emitFx(room, { type: "delta", playerId: player.id, amount: prize });
      emitFx(room, { type: "cash" });
    } else {
      addLog(room, `${player.name} 在免费停车安全休息。`);
    }
    finishLanding(room);
    return;
  }
  if (tile.type === "tax") {
    addLog(room, `${player.name} 缴纳【${tile.name}】${fmtMoney(tile.amount)}。`);
    emitFx(room, { type: "pay" });
    chargePlayer(room, player, tile.amount, null, true);
    finishLanding(room);
    return;
  }
  if (tile.type === "chance" || tile.type === "chest") {
    const deck = tile.type === "chance" ? CHANCE_CARDS : CHEST_CARDS;
    const card = deck[Math.floor(Math.random() * deck.length)];
    const cardTitle = tile.type === "chance" ? "机会卡" : "命运卡";
    addLog(room, `${player.name} 抽到${cardTitle}：${card.text}`);
    room.lastCard = {
      id: Date.now() + Math.random(),
      title: cardTitle,
      icon: tile.icon,
      text: card.text,
      playerName: player.name
    };
    emitFx(room, { type: "card" });

    if (card.type === "money") {
      player.cash += card.amount;
      emitFx(room, { type: "delta", playerId: player.id, amount: card.amount });
    } else if (card.type === "tax") {
      chargePlayer(room, player, card.amount, null, true);
    } else if (card.type === "jailCard") {
      player.jailCards += 1;
    } else if (card.type === "jail") {
      sendToJail(room, player);
    } else if (card.type === "moveRel") {
      movePlayer(room, player, card.steps);
      resolveLanding(room, player);
      return;
    } else if (card.type === "moveTo") {
      if (card.collectGo && card.target <= player.pos) {
        player.cash += 2000;
        addLog(room, `${player.name} 经过起点，领取 ¥2,000！`);
        emitFx(room, { type: "delta", playerId: player.id, amount: 2000 });
      }
      player.pos = card.target;
      if (card.target !== 0) {
        resolveLanding(room, player);
        return;
      }
    } else if (card.type === "repairs") {
      let cost = 0;
      for (const t of BOARD) {
        if (t.type === "prop" && room.properties[t.id].owner === player.id) {
          const pr = room.properties[t.id];
          cost += pr.houses === 5 ? card.perHotel : pr.houses * card.perHouse;
        }
      }
      if (cost > 0) {
        addLog(room, `${player.name} 支付修缮费用 ${fmtMoney(cost)}。`);
        chargePlayer(room, player, cost, null, true);
      }
    } else if (card.type === "fromAll") {
      for (const other of alivePlayers(room)) {
        if (other.id !== player.id) chargePlayer(room, other, card.amount, player, false);
      }
    } else if (card.type === "toAll") {
      for (const other of alivePlayers(room)) {
        if (other.id !== player.id) chargePlayer(room, player, card.amount, other, false);
      }
    }
    finishLanding(room);
    return;
  }

  if (tile.type === "prop") {
    const prop = room.properties[tile.id];
    if (prop.owner === null) {
      room.phase = "decision";
      room.pendingTileId = tile.id;
      resetTurnTimer(room);
      broadcastRoom(room);
      scheduleAI(room, 750);
      return;
    }
    if (prop.owner === player.id) {
      addLog(room, `${player.name} 回到自己的地产【${tile.name}】。`);
      finishLanding(room);
      return;
    }
    if (prop.mortgaged) {
      addLog(room, `【${tile.name}】处于抵押中，${player.name} 免交过路费。`);
      finishLanding(room);
      return;
    }
    const owner = room.players[prop.owner];
    const rent = calcRent(room, tile);
    addLog(room, `${player.name} 踩到 ${owner.name} 的【${tile.name}】，支付过路费 ${fmtMoney(rent)}！`);
    emitFx(room, { type: "pay" });
    chargePlayer(room, player, rent, owner, false);
    finishLanding(room);
  }
}

function performRoll(room, player) {
  const fromPos = player.pos;
  const d1 = 1 + Math.floor(Math.random() * 6);
  const d2 = 1 + Math.floor(Math.random() * 6);
  const isDouble = d1 === d2;
  room.dice = [d1, d2];
  room.lastCard = null;
  room.mustRollAgain = false;

  addLog(room, `${player.icon} ${player.name} 掷出 ${d1} + ${d2} = ${d1 + d2}${isDouble ? "（双数！）" : ""}`);

  if (player.inJail) {
    if (isDouble) {
      player.inJail = false;
      player.jailTurns = 0;
      addLog(room, `${player.name} 掷出双数，成功出狱！`);
    } else {
      player.jailTurns += 1;
      if (player.jailTurns >= 3) {
        player.inJail = false;
        player.jailTurns = 0;
        addLog(room, `${player.name} 服满 3 回合，强制交纳 ¥500 出狱。`);
        chargePlayer(room, player, 500, null, true);
        if (player.bankrupt) {
          finishLanding(room);
          return;
        }
      } else {
        addLog(room, `${player.name} 未掷出双数，继续服刑（${player.jailTurns}/3）。`);
        emitFx(room, { type: "roll", playerId: player.id, dice: [d1, d2], fromPos, toPos: fromPos });
        finishLanding(room);
        return;
      }
    }
  } else if (isDouble) {
    room.doublesCount += 1;
    if (room.doublesCount >= 3) {
      addLog(room, `${player.name} 连续三次双数，直接入狱！`);
      sendToJail(room, player);
      finishLanding(room);
      return;
    }
    room.mustRollAgain = true;
  } else {
    room.doublesCount = 0;
  }

  movePlayer(room, player, d1 + d2);
  emitFx(room, { type: "roll", playerId: player.id, dice: [d1, d2], fromPos, toPos: player.pos });
  resolveLanding(room, player);
}

function performBuy(room, player) {
  const tile = BOARD[room.pendingTileId];
  if (!tile || tile.type !== "prop") return;
  const prop = room.properties[tile.id];
  if (prop.owner !== null || player.cash < tile.price) return;
  player.cash -= tile.price;
  prop.owner = player.id;
  room.pendingTileId = null;
  addLog(room, `🏠 ${player.name} 花费 ${fmtMoney(tile.price)} 买下了【${tile.name}】！`);
  emitFx(room, { type: "buy", playerId: player.id, tileId: tile.id });
  emitFx(room, { type: "delta", playerId: player.id, amount: -tile.price });
  finishLanding(room);
}

function performSkip(room, player) {
  const tile = BOARD[room.pendingTileId];
  room.pendingTileId = null;
  if (tile) addLog(room, `${player.name} 跳过购买【${tile.name}】。`);
  finishLanding(room);
}

function advanceTurn(room) {
  if (room.status !== "playing") return;
  clearTimeout(room.aiTimer);
  room.doublesCount = 0;
  room.mustRollAgain = false;
  room.pendingTileId = null;
  room.lastCard = null;

  let safety = 0;
  do {
    room.currentIdx = (room.currentIdx + 1) % room.players.length;
    if (room.currentIdx === 0) room.round += 1;
    safety += 1;
  } while (room.players[room.currentIdx].bankrupt && safety <= room.players.length);

  room.phase = "idle";
  resetTurnTimer(room);
  broadcastRoom(room);
  scheduleAI(room, 800);
}

// ==============================
// Trade Helpers
// ==============================
function tileValueForAI(tileId) {
  const t = BOARD[tileId];
  return t ? t.price : 0;
}

function executeTrade(room, trade) {
  const from = room.players.find((p) => p.id === trade.fromId);
  const to = room.players.find((p) => p.id === trade.toId);
  if (!from || !to || from.bankrupt || to.bankrupt) return false;
  if (from.cash < trade.offerCash || to.cash < trade.requestCash) return false;

  for (const tid of trade.offerTiles) {
    const pr = room.properties[tid];
    if (!pr || pr.owner !== from.id || pr.houses > 0) return false;
  }
  for (const tid of trade.requestTiles) {
    const pr = room.properties[tid];
    if (!pr || pr.owner !== to.id || pr.houses > 0) return false;
  }

  from.cash = from.cash - trade.offerCash + trade.requestCash;
  to.cash = to.cash + trade.offerCash - trade.requestCash;
  for (const tid of trade.offerTiles) room.properties[tid].owner = to.id;
  for (const tid of trade.requestTiles) room.properties[tid].owner = from.id;

  addLog(room, `🤝 ${from.name} 与 ${to.name} 达成交易！`);
  emitFx(room, { type: "buy" });
  return true;
}

// ==============================
// Socket.io Handlers
// ==============================
io.on("connection", (socket) => {
  socket.on("room:create", (payload, ack) => {
    const { name, startCash, freeParkingMode, turnSeconds } = payload || {};
    const { room, player } = createRoom(name, startCash, freeParkingMode, turnSeconds);
    player.socketId = socket.id;
    socket.data = { roomCode: room.code, playerId: player.id };
    socket.join(room.code);
    addLog(room, `${player.name} 创建了房间 ${room.code}`);
    broadcastRoom(room);
    if (ack) ack({ ok: true, roomCode: room.code, playerId: player.id, token: player.token });
  });

  socket.on("room:join", (payload, ack) => {
    const code = String(payload?.roomCode || "").trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) return ack && ack({ ok: false, error: "房间不存在，请检查房间号" });
    if (room.status !== "lobby") return ack && ack({ ok: false, error: "该房间已经开局" });
    if (room.players.length >= 4) return ack && ack({ ok: false, error: "房间已满（最多 4 人）" });

    const seatId = room.players.length;
    const preset = SEAT_PRESETS[seatId];
    const player = {
      id: seatId,
      name: sanitizeName(payload?.name, `玩家 ${seatId + 1}`),
      color: preset.color,
      icon: preset.icon,
      isAI: false,
      isHost: false,
      connected: true,
      token: makeToken(),
      socketId: socket.id,
      cash: room.startCash,
      pos: 0,
      inJail: false,
      jailTurns: 0,
      jailCards: 0,
      bankrupt: false
    };
    room.players.push(player);
    socket.data = { roomCode: room.code, playerId: player.id };
    socket.join(room.code);
    addLog(room, `${player.name} 加入了房间`);
    broadcastRoom(room);
    if (ack) ack({ ok: true, roomCode: room.code, playerId: player.id, token: player.token });
  });

  socket.on("room:reconnect", (payload, ack) => {
    const code = String(payload?.roomCode || "").trim().toUpperCase();
    const token = String(payload?.token || "");
    const room = rooms.get(code);
    if (!room) return ack && ack({ ok: false, error: "房间已过期" });
    const player = room.players.find((p) => !p.isAI && p.token === token);
    if (!player) return ack && ack({ ok: false, error: "身份验证失败" });
    player.connected = true;
    player.socketId = socket.id;
    socket.data = { roomCode: room.code, playerId: player.id };
    socket.join(room.code);
    broadcastRoom(room);
    if (ack) ack({ ok: true, roomCode: room.code, playerId: player.id, token: player.token });
  });

  socket.on("room:addAI", () => {
    const ctx = getSocketContext(socket);
    if (!ctx || !ctx.player.isHost || ctx.room.status !== "lobby" || ctx.room.players.length >= 4) return;
    const seatId = ctx.room.players.length;
    const preset = SEAT_PRESETS[seatId];
    ctx.room.players.push({
      id: seatId,
      name: `电脑 ${seatId + 1}`,
      color: preset.color,
      icon: preset.icon,
      isAI: true,
      isHost: false,
      connected: true,
      token: null,
      socketId: null,
      cash: ctx.room.startCash,
      pos: 0,
      inJail: false,
      jailTurns: 0,
      jailCards: 0,
      bankrupt: false
    });
    broadcastRoom(ctx.room);
  });

  socket.on("room:removeLastAI", () => {
    const ctx = getSocketContext(socket);
    if (!ctx || !ctx.player.isHost || ctx.room.status !== "lobby") return;
    for (let i = ctx.room.players.length - 1; i >= 0; i--) {
      if (ctx.room.players[i].isAI) {
        ctx.room.players.splice(i, 1);
        break;
      }
    }
    ctx.room.players.forEach((p, idx) => {
      p.id = idx;
      p.color = SEAT_PRESETS[idx].color;
      p.icon = SEAT_PRESETS[idx].icon;
    });
    broadcastRoom(ctx.room);
  });

  socket.on("room:start", (ack) => {
    const ctx = getSocketContext(socket);
    if (!ctx || !ctx.player.isHost || ctx.room.status !== "lobby") return;
    if (ctx.room.players.length < 2) {
      return ack && ack({ ok: false, error: "至少需要 2 位玩家（可先添加电脑）" });
    }
    const { room } = ctx;
    room.status = "playing";
    room.properties = createEmptyProperties();
    room.currentIdx = 0;
    room.round = 1;
    room.pot = 0;
    room.dice = [1, 1];
    room.doublesCount = 0;
    room.phase = "idle";
    room.pendingTileId = null;
    room.pendingTrade = null;
    room.mustRollAgain = false;
    room.lastCard = null;
    room.rankings = null;
    room.players.forEach((p) => {
      p.cash = room.startCash;
      p.pos = 0;
      p.inJail = false;
      p.jailTurns = 0;
      p.jailCards = 0;
      p.bankrupt = false;
    });
    addLog(room, `游戏开始！共 ${room.players.length} 位玩家，初始资金 ${fmtMoney(room.startCash)}。`);
    resetTurnTimer(room);
    broadcastRoom(room);
    scheduleAI(room, 800);
    if (ack) ack({ ok: true });
  });

  socket.on("game:rematch", () => {
    const ctx = getSocketContext(socket);
    if (!ctx || !ctx.player.isHost) return;
    const { room } = ctx;
    clearTimeout(room.aiTimer);
    clearTimeout(room.turnTimer);
    room.turnDeadline = null;
    room.status = "lobby";
    room.properties = createEmptyProperties();
    room.pot = 0;
    room.rankings = null;
    room.lastCard = null;
    room.pendingTileId = null;
    room.pendingTrade = null;
    room.phase = "idle";
    room.players.forEach((p) => {
      p.cash = room.startCash;
      p.pos = 0;
      p.inJail = false;
      p.jailTurns = 0;
      p.jailCards = 0;
      p.bankrupt = false;
    });
    broadcastRoom(room);
  });

  socket.on("game:roll", () => {
    const ctx = getSocketContext(socket);
    if (!ctx || ctx.room.status !== "playing") return;
    const active = currentPlayer(ctx.room);
    if (!active || active.id !== ctx.player.id || active.bankrupt) return;
    if (ctx.room.phase === "endTurn" && ctx.room.mustRollAgain) ctx.room.phase = "idle";
    if (ctx.room.phase !== "idle") return;
    performRoll(ctx.room, active);
  });

  socket.on("game:buy", () => {
    const ctx = getSocketContext(socket);
    if (!ctx || ctx.room.status !== "playing" || ctx.room.phase !== "decision") return;
    const active = currentPlayer(ctx.room);
    if (!active || active.id !== ctx.player.id) return;
    performBuy(ctx.room, active);
  });

  socket.on("game:skip", () => {
    const ctx = getSocketContext(socket);
    if (!ctx || ctx.room.status !== "playing" || ctx.room.phase !== "decision") return;
    const active = currentPlayer(ctx.room);
    if (!active || active.id !== ctx.player.id) return;
    performSkip(ctx.room, active);
  });

  socket.on("game:endTurn", () => {
    const ctx = getSocketContext(socket);
    if (!ctx || ctx.room.status !== "playing" || ctx.room.phase !== "endTurn") return;
    const active = currentPlayer(ctx.room);
    if (!active || active.id !== ctx.player.id || ctx.room.mustRollAgain) return;
    advanceTurn(ctx.room);
  });

  socket.on("game:payBail", () => {
    const ctx = getSocketContext(socket);
    if (!ctx || ctx.room.status !== "playing" || ctx.room.phase !== "idle") return;
    const active = currentPlayer(ctx.room);
    if (!active || active.id !== ctx.player.id || !active.inJail || active.cash < 500) return;
    active.cash -= 500;
    if (ctx.room.freeParkingMode === "pot") ctx.room.pot += 500;
    active.inJail = false;
    active.jailTurns = 0;
    addLog(ctx.room, `${active.name} 交纳 ¥500 保释金出狱。`);
    emitFx(ctx.room, { type: "delta", playerId: active.id, amount: -500 });
    broadcastRoom(ctx.room);
  });

  socket.on("game:useJailCard", () => {
    const ctx = getSocketContext(socket);
    if (!ctx || ctx.room.status !== "playing" || ctx.room.phase !== "idle") return;
    const active = currentPlayer(ctx.room);
    if (!active || active.id !== ctx.player.id || !active.inJail || active.jailCards <= 0) return;
    active.jailCards -= 1;
    active.inJail = false;
    active.jailTurns = 0;
    addLog(ctx.room, `${active.name} 使用「免罪出狱卡」出狱。`);
    broadcastRoom(ctx.room);
  });

  socket.on("game:build", ({ tileId } = {}) => {
    const ctx = getSocketContext(socket);
    if (!ctx || ctx.room.status !== "playing") return;
    const tile = BOARD[tileId];
    if (!tile || tile.type !== "prop" || tile.group === "station") return;
    const prop = ctx.room.properties[tileId];
    const cost = GROUPS[tile.group].houseCost;
    if (prop.owner !== ctx.player.id || prop.mortgaged || prop.houses >= 5) return;
    if (!ownsFullGroup(ctx.room, ctx.player.id, tile.group) || ctx.player.cash < cost) return;
    ctx.player.cash -= cost;
    prop.houses += 1;
    const label = prop.houses === 5 ? "酒店" : `${prop.houses} 栋房子`;
    addLog(ctx.room, `${ctx.player.name} 在【${tile.name}】扩建为${label}，花费 ${fmtMoney(cost)}。`);
    emitFx(ctx.room, { type: "build", playerId: ctx.player.id, tileId });
    emitFx(ctx.room, { type: "delta", playerId: ctx.player.id, amount: -cost });
    broadcastRoom(ctx.room);
  });

  socket.on("game:sell", ({ tileId } = {}) => {
    const ctx = getSocketContext(socket);
    if (!ctx || ctx.room.status !== "playing") return;
    const tile = BOARD[tileId];
    if (!tile || tile.type !== "prop" || tile.group === "station") return;
    const prop = ctx.room.properties[tileId];
    if (prop.owner !== ctx.player.id || prop.houses <= 0) return;
    const gain = Math.floor(GROUPS[tile.group].houseCost * 0.5);
    prop.houses -= 1;
    ctx.player.cash += gain;
    addLog(ctx.room, `${ctx.player.name} 出售了【${tile.name}】1 级建筑，收回 ${fmtMoney(gain)}。`);
    emitFx(ctx.room, { type: "delta", playerId: ctx.player.id, amount: gain });
    broadcastRoom(ctx.room);
  });

  socket.on("game:mortgage", ({ tileId } = {}) => {
    const ctx = getSocketContext(socket);
    if (!ctx || ctx.room.status !== "playing") return;
    const tile = BOARD[tileId];
    if (!tile || tile.type !== "prop") return;
    const prop = ctx.room.properties[tileId];
    if (prop.owner !== ctx.player.id || prop.mortgaged || prop.houses > 0) return;
    const gain = Math.floor(tile.price * 0.5);
    prop.mortgaged = true;
    ctx.player.cash += gain;
    addLog(ctx.room, `${ctx.player.name} 抵押了【${tile.name}】，获得 ${fmtMoney(gain)}。`);
    emitFx(ctx.room, { type: "delta", playerId: ctx.player.id, amount: gain });
    broadcastRoom(ctx.room);
  });

  socket.on("game:redeem", ({ tileId } = {}) => {
    const ctx = getSocketContext(socket);
    if (!ctx || ctx.room.status !== "playing") return;
    const tile = BOARD[tileId];
    if (!tile || tile.type !== "prop") return;
    const prop = ctx.room.properties[tileId];
    const cost = Math.floor(tile.price * 0.55);
    if (prop.owner !== ctx.player.id || !prop.mortgaged || ctx.player.cash < cost) return;
    prop.mortgaged = false;
    ctx.player.cash -= cost;
    addLog(ctx.room, `${ctx.player.name} 赎回了【${tile.name}】，支付 ${fmtMoney(cost)}。`);
    emitFx(ctx.room, { type: "delta", playerId: ctx.player.id, amount: -cost });
    broadcastRoom(ctx.room);
  });

  // Trading
  socket.on("trade:offer", (payload, ack) => {
    const ctx = getSocketContext(socket);
    if (!ctx || ctx.room.status !== "playing") return;
    const { room, player } = ctx;
    if (room.pendingTrade) return ack && ack({ ok: false, error: "当前已有待处理的交易" });

    const toId = Number(payload?.toId);
    const target = room.players.find((p) => p.id === toId && !p.bankrupt);
    if (!target || target.id === player.id) return ack && ack({ ok: false, error: "交易对象无效" });

    const offerCash = Math.max(0, Math.floor(Number(payload?.offerCash) || 0));
    const requestCash = Math.max(0, Math.floor(Number(payload?.requestCash) || 0));
    const offerTiles = Array.isArray(payload?.offerTiles) ? payload.offerTiles.map(Number) : [];
    const requestTiles = Array.isArray(payload?.requestTiles) ? payload.requestTiles.map(Number) : [];

    if (offerCash === 0 && requestCash === 0 && offerTiles.length === 0 && requestTiles.length === 0) {
      return ack && ack({ ok: false, error: "请至少选择一项现金或地产" });
    }
    if (player.cash < offerCash || target.cash < requestCash) {
      return ack && ack({ ok: false, error: "一方现金不足" });
    }
    for (const tid of offerTiles) {
      const pr = room.properties[tid];
      if (!pr || pr.owner !== player.id || pr.houses > 0) return ack && ack({ ok: false, error: "请先卖掉所选地产上的房子" });
    }
    for (const tid of requestTiles) {
      const pr = room.properties[tid];
      if (!pr || pr.owner !== target.id || pr.houses > 0) return ack && ack({ ok: false, error: "对方地产上有房子，暂不可交易" });
    }

    const trade = {
      id: Date.now(),
      fromId: player.id,
      toId: target.id,
      offerCash,
      requestCash,
      offerTiles,
      requestTiles
    };

    if (target.isAI) {
      const offerVal = offerCash + offerTiles.reduce((s, id) => s + tileValueForAI(id), 0);
      const reqVal = requestCash + requestTiles.reduce((s, id) => s + tileValueForAI(id), 0);
      if (offerVal >= reqVal * 1.05 && offerVal > 0) {
        executeTrade(room, trade);
        broadcastRoom(room);
        return ack && ack({ ok: true, message: `${target.name} 觉得划算，已接受交易！` });
      }
      addLog(room, `${target.name} 拒绝了 ${player.name} 的交易提议。`);
      broadcastRoom(room);
      return ack && ack({ ok: false, error: `${target.name} 觉得不够划算，拒绝了交易` });
    }

    room.pendingTrade = trade;
    addLog(room, `${player.name} 向 ${target.name} 发起了交易提议。`);
    broadcastRoom(room);
    if (ack) ack({ ok: true });
  });

  socket.on("trade:accept", () => {
    const ctx = getSocketContext(socket);
    if (!ctx || !ctx.room.pendingTrade) return;
    if (ctx.room.pendingTrade.toId !== ctx.player.id) return;
    const trade = ctx.room.pendingTrade;
    ctx.room.pendingTrade = null;
    executeTrade(ctx.room, trade);
    broadcastRoom(ctx.room);
  });

  socket.on("trade:decline", () => {
    const ctx = getSocketContext(socket);
    if (!ctx || !ctx.room.pendingTrade) return;
    const tr = ctx.room.pendingTrade;
    if (tr.toId !== ctx.player.id && tr.fromId !== ctx.player.id) return;
    ctx.room.pendingTrade = null;
    addLog(ctx.room, `${ctx.player.name} 取消/拒绝了交易提议。`);
    broadcastRoom(ctx.room);
  });

  socket.on("game:settle", () => {
    const ctx = getSocketContext(socket);
    if (!ctx || !ctx.player.isHost || ctx.room.status !== "playing") return;
    checkVictory(ctx.room, true);
    broadcastRoom(ctx.room);
  });

  socket.on("chat:send", ({ text } = {}) => {
    const ctx = getSocketContext(socket);
    if (!ctx) return;
    const clean = String(text || "").trim().slice(0, 80);
    if (!clean) return;
    ctx.room.chat.unshift({
      name: ctx.player.name,
      color: ctx.player.color,
      icon: ctx.player.icon,
      text: clean,
      ts: Date.now()
    });
    if (ctx.room.chat.length > 40) ctx.room.chat.pop();
    broadcastRoom(ctx.room);
  });

  socket.on("emoji:send", ({ emoji } = {}) => {
    const ctx = getSocketContext(socket);
    if (!ctx || !ALLOWED_EMOJIS.includes(emoji)) return;
    emitFx(ctx.room, { type: "emoji", emoji, name: ctx.player.name, icon: ctx.player.icon });
  });

  socket.on("disconnect", () => {
    const ctx = getSocketContext(socket);
    if (!ctx) return;
    ctx.player.connected = false;
    ctx.player.socketId = null;
    broadcastRoom(ctx.room);
  });
});

setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    const anyOnline = room.players.some((p) => !p.isAI && p.connected);
    if (!anyOnline && now - room.updatedAt > 30 * 60 * 1000) {
      clearTimeout(room.aiTimer);
      clearTimeout(room.turnTimer);
      rooms.delete(code);
    }
  }
}, 5 * 60 * 1000);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`🎲 大富翁联机服务已启动: http://localhost:${PORT}`);
});
