import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { handleCorsPreflight, withCors } from "@/lib/cors";
import { parseCapture } from "@/lib/capture-policy";
import { parseReminder, switchPeriod } from "@/lib/reminder-parser";

export const OPTIONS=handleCorsPreflight;
export async function POST(request:Request) {
  if (!await isAuthenticated(request)) return withCors(request,NextResponse.json({}, {status:401}));
  const body=await request.json().catch(()=>null);
  if (typeof body?.text!=="string" || body.text.length>500)
    return withCors(request,NextResponse.json({}, {status:400}));
  const reference=Date.now();
  const schedule=parseReminder(parseCapture(body.text,"auto").text,reference,body.timeZone);
  const alternate=schedule && switchPeriod(schedule,reference,body.timeZone);
  return withCors(request,NextResponse.json({reference,at:schedule?.at,alternate:alternate?.at,label:schedule?.repeat?.label},
    {headers:{"Cache-Control":"no-store"}}));
}
