// Lets the jotwhen command tell this app from other programs on the same port.
export function GET() {
  return Response.json({ app: "jotwhen" });
}
