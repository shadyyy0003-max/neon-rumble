const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const path = require("path");
const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });
app.use(express.static(__dirname));
app.get("/health", (_req, res) => res.status(200).send("ok"));
const rooms = new Map();
function code(){return Math.random().toString(36).slice(2,7).toUpperCase();}
io.on("connection", socket => {
  socket.on("create-room", () => {
    let room; do { room=code(); } while(rooms.has(room));
    rooms.set(room, { host: socket.id, guest: null, characters: [0,1] });
    socket.join(room); socket.emit("room-created", {room});
  });
  socket.on("join-room", ({room}) => {
    room=String(room||"").toUpperCase(); const r=rooms.get(room);
    if(!r){socket.emit("room-error",{message:"找不到這個房間，請確認代碼。"});return;}
    if(r.guest){socket.emit("room-error",{message:"房間已滿。"});return;}
    r.guest=socket.id; socket.join(room); socket.emit("room-joined",{room});
    io.to(r.host).emit("peer-joined");
    io.to(r.host).emit("peer-character",{player:1,character:r.characters[1]});
    socket.emit("peer-character",{player:0,character:r.characters[0]});
  });
  socket.on("select-character", d => {
    const room=String(d?.room||"").toUpperCase(), r=rooms.get(room);
    if(!r || (socket.id!==r.host && socket.id!==r.guest)) return;
    const player=socket.id===r.host?0:1, character=Number(d.character);
    if(!Number.isInteger(character)||character<0||character>5) return;
    r.characters[player]=character;
    socket.to(room).emit("peer-character",{player,character});
  });
  socket.on("player-input", d => {
    const room=String(d?.room||"").toUpperCase(), r=rooms.get(room);
    if(!r || (socket.id!==r.host && socket.id!==r.guest)) return;
    socket.to(room).emit("peer-input",{actions:Array.isArray(d.actions)?d.actions:[]});
  });
  socket.on("game-state", d => {
    const room=String(d?.room||"").toUpperCase(), r=rooms.get(room);
    if(!r || socket.id!==r.host || !r.guest || !d.state) return;
    // Only the room host may publish authoritative combat state.
    socket.to(room).emit("game-state", d.state);
  });
  socket.on("start-match", d => {
    const room=String(d?.room||"").toUpperCase(), r=rooms.get(room);
    if(r && socket.id===r.host && r.guest){
      const chars=Array.isArray(d.characters)?d.characters:r.characters;
      r.characters=[Number(chars[0])||0,Number(chars[1])||1];
      io.to(room).emit("match-start",{characters:r.characters});
    }
  });
  socket.on("disconnect",()=>{
    for(const [room,r] of rooms){
      if(r.host===socket.id){io.to(room).emit("peer-left");rooms.delete(room);}
      else if(r.guest===socket.id){r.guest=null;io.to(r.host).emit("peer-left");}
    }
  });
});
const PORT=process.env.PORT||3000;
server.listen(PORT,"0.0.0.0",()=>console.log(`NEON RUMBLE online server listening on ${PORT}`));
