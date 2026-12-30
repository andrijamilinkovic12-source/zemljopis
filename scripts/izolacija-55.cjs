// Samo za lokalne provere u zasebnom procesu.
const net=require('node:net'), db=require('mongoose');
const zabrani=()=>{throw Error('Zabranjena mreza u izolovanom testu')};
net.Socket.prototype.connect=net.Server.prototype.listen=global.fetch=zabrani;
db.connect=db.Connection.prototype.openUri=zabrani;
require('dotenv').config=()=>({});
Object.assign(process.env,{ZEMLJOPIS_TEST_MODE:'true',NODE_ENV:'test',MONGO_URI:'synthetic'});
delete process.env.ZEMLJOPIS_TEST_DNEVNIK;
