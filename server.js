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
    rooms.set(room, { host: socket.id, guest: null });
    socket.join(room); socket.emit("room-created", {room});
  });
  socket.on("join-room", ({room}) => {
    room=String(room||"").toUpperCase(); const r=rooms.get(room);
    if(!r){socket.emit("room-error",{message:"找不到這個房間，請確認代碼。"});return;}
    if(r.guest){socket.emit("room-error",{message:"房間已滿。"});return;}
    r.guest=socket.id; socket.join(room); socket.emit("room-joined",{room});
    io.to(r.host).emit("peer-joined");
  });
  socket.on("player-input", d => {
    const r=rooms.get(String(d.room||"").toUpperCase());
    if(!r || (socket.id!==r.host && socket.id!==r.guest)) return;
    socket.to(d.room).emit("peer-input",{actions:Array.isArray(d.actions)?d.actions:[]});
  });
  socket.on("start-match", d => {
    const r=rooms.get(String(d.room||"").toUpperCase());
    if(r && socket.id===r.host) socket.to(d.room).emit("match-start",{characters:d.characters});
  });
  socket.on("disconnect",()=>{
    for(const [room,r] of rooms){if(r.host===socket.id){io.to(room).emit("peer-left");rooms.delete(room);}else if(r.guest===socket.id){r.guest=null;io.to(r.host).emit("peer-left");}}
  });
});
const PORT=process.env.PORT||3000;
server.listen(PORT, "0.0.0.0", () => console.log(`NEON RUMBLE online server listening on ${PORT}`));
