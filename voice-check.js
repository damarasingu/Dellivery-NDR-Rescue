import { createInterface } from "node:readline/promises";
import { setTimeout as pause } from "node:timers/promises";
import { voiceDemo, reminderXML } from "./extras.js";
const {TWILIO_ACCOUNT_SID:sid,TWILIO_FROM:from,VOICE_TEST_TO:to}=process.env;
const token=(process.env.TWILIO_AUTH_TOKEN||"").trim().replace(/^(['"])(.*)\1$/, "$2").trim();
let closeSession;
async function read(path) {
  const r=await fetch("https://api.twilio.com/2010-04-01/Accounts/"+sid+path,{
    headers:{Authorization:"Basic "+Buffer.from(sid+":"+token).toString("base64")},
    signal:AbortSignal.timeout(12000),redirect:"error"
  });
  if(!r.ok) {
    const error=await r.json().catch(()=>({}));
    const code=Number.isInteger(error?.code)?" · Twilio "+error.code:"";
    if(r.status===401)throw Error("Authentication failed (HTTP 401"+code+"). Copy the live Account SID and Auth Token from the same Twilio account. Check for an old token or test credentials.");
    throw Error("Twilio status check failed (HTTP "+r.status+code+").");
  }
  return r.json();
}
async function main(){
  if(!/^AC[a-f0-9]{32}$/i.test(sid))throw Error("Copy the Account SID starting with AC.");
  if(/^(AC|SK)[a-f0-9]{32}$/i.test(token))throw Error("A SID was pasted into the Auth Token field. Copy the separate live Auth Token.");
  if(!token||/[\s*•]/.test(token))throw Error("Copy the actual Auth Token using its copy button. Do not copy masking characters.");
  const account=await read(".json");
  if(account.status!=="active") throw Error("Twilio account is not active.");
  if(process.argv.includes("--auth-only"))return console.log("Twilio authentication succeeded. No call made.");
  if(from===to||![from,to].every(n=>/^\+[1-9]\d{7,14}$/.test(n)))throw Error("Enter two different international phone numbers with country codes.");
  const trial=account.type==="Trial";
  if(trial){
    console.log("Trial account. Check both numbers against the Voice console before proceeding.");
  }else{
  const numbers=await read("/IncomingPhoneNumbers.json?PhoneNumber="+encodeURIComponent(from));
  if(!numbers.incoming_phone_numbers.some(n=>n.phone_number===from&&n.capabilities?.voice))
    throw Error("That caller number is not listed as voice-capable on this account.");
  console.log("Account and caller verified. Confirm your destination is verified in Twilio.");
  }
  const ui=createInterface({input:process.stdin,output:process.stdout});
  let consent;
  try{
    const script=reminderXML(voiceDemo).replace(/<[^>]*>/g,"");
    consent=await ui.question("One potentially billable test call to your own phone ending "+to.slice(-4)+" after one minute without a reply. It will play "+script+". Type CALL to confirm, or press Enter to cancel: ");
  }finally{ui.close()}
  if(consent!=="CALL")return console.log("Cancelled. No call made.");
  Object.assign(process.env,{
    TWILIO_AUTH_TOKEN:token,TWILIO_TRIAL:String(trial),VOICE_ENABLED:"true",VOICE_TEST_AWB:"LOCAL-TEST",
    VOICE_WEBHOOK:"",TMS_API_KEY:"",OPS_TOKEN:"",ENABLE_EVAL:"false",
    HOST:"127.0.0.1",PORT:"3922",DB_PATH:":memory:",REMINDER_MINUTES:"0.5",
    LOCAL_VOICE_SESSION:"true"
  });
  const {voiceCase:c,closeVoiceSession}=await import("./server.js");
  closeSession=closeVoiceSession;
  console.log("Open http://127.0.0.1:3922/#"+c.id);
  console.log("One reminder after 30 seconds. Reply before handoff or press Ctrl+C to cancel.");
  while(c.status==="waiting") await pause(500);
  if(c.replied || c.status==="blocked") return console.log("Reply received. No call placed.");
  while(!c.voiceFinished) await pause(500);
  console.log(c.voiceFinished,c.voiceError||"");
  if(!c.callSid) return console.log("Check Twilio call logs before trying again.");
  for(let i=0;i<20;i++){
    await pause(3000);
    const call=await read("/Calls/"+c.callSid+".json");
    if(["completed","failed","busy","no-answer","canceled"].includes(call.status)){
      return console.log("Twilio status:",call.status);
    }
  }
  console.log("Status pending. Check the Twilio call log.");
}
main().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>closeSession?.());
