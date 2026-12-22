// One-time, loopback-only Windows setup. No credential in argv, URLs or logs.
import http from "node:http";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const path = "/" + randomUUID();
const broker = fileURLToPath(new URL("./voice-setup.ps1", import.meta.url));
let origin;
const server = http.createServer(async (req, res) => {
  res.setHeader("Cache-Control","no-store");
  res.setHeader("Referrer-Policy","same-origin");
  res.setHeader("Content-Security-Policy","default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'");
  res.setHeader("Content-Type","text/html; charset=utf-8");
  if ("http://" + req.headers.host !== origin || req.url !== path) return res.writeHead(404).end();
  if (req.method==="GET") return res.end(`<!doctype html><title>Dellivery voice setup</title>
  <style>body{max-width:480px;margin:6vh auto;background:#f4f1e8;color:#123b37;font:16px/1.5 system-ui;padding:20px}input,button{display:block;width:100%;padding:12px;margin:5px 0 16px;box-sizing:border-box}button{color:#f4f1e8;background:#123b37}</style>
  <h1>Dellivery voice setup</h1><p>Verify with Twilio and save encrypted settings to this Windows profile. No calls will be placed.</p>
  <form method="post" autocomplete="off">
  <label>Account SID<input required name="sid" type="password" autocomplete="off"></label>
  <label>Primary Auth Token<input required name="token" type="password" autocomplete="off"></label>
  <label>Twilio caller<input required name="caller" type="tel"></label>
  <label>Verified recipient<input required name="recipient" type="tel"></label>
  <button>Verify and save</button></form>`);
  if(req.method!=="POST"||req.headers.origin!==origin||!req.headers["content-type"]?.startsWith("application/x-www-form-urlencoded"))return res.writeHead(403).end();
  let raw="";
  for await (const part of req) {
    raw+=part;
    if(raw.length>2048)return res.writeHead(413).end();
  }
  const form=new URLSearchParams(raw);
  const [sid,token,caller,recipient]=["sid","token","caller","recipient"].map(k=>form.get(k)?.trim()||"");
  if(!/^AC[a-f0-9]{32}$/i.test(sid)||!token||caller===recipient||![caller,recipient].every(n=>/^\+[1-9]\d{7,14}$/.test(n)))return res.end("Check the account SID and two distinct international numbers.");
  const result=spawnSync("powershell.exe",["-NoProfile","-File",broker,"-Enroll"],{
    windowsHide:true,encoding:"utf8",timeout:24000,input:JSON.stringify({sid,token,caller,recipient})
  });
  if(result.status!==0)return res.end(result.stderr?.includes("401")?"Twilio rejected authentication. No settings saved.":"Unable to verify or save settings. Check the live credentials and connection.");
  res.end("Twilio authentication succeeded. Saved with Windows encryption. No call made.");
  server.close();
});
server.listen(0,"127.0.0.1",()=>{
  origin="http://127.0.0.1:"+server.address().port;
  console.log("Open this local setup link within five minutes:",origin+path);
});
setTimeout(()=>server.close(),300000).unref();
