// Shared by the browser exporter and the local MCP server.
export function notionMarkdown(notes) {
  return notes.map(n=>{
    const title = (n.title || n.rawText).split("\n")[0].slice(0,120);
    const m = n.metadata;
    return [
      "# "+title,
      n.rawText !== title && n.rawText,
      n.status === "completed" && n.summary && n.summary !== n.rawText && n.summary,
      m.nextStep && "**Next step** "+m.nextStep,
      m.subtasks?.map(t=>"- ["+(t.done?"x":" ")+"] "+t.text).join("\n"),
      n.remindAt && "**Reminder** "+new Date(n.remindAt).toISOString(),
      m.tags?.map(tag=>"#"+tag).join(" "),
    ].filter(Boolean).join("\n\n");
  }).join("\n\n---\n\n")+"\n";
}
