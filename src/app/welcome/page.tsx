import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { TryIt } from "./TryIt";

export const metadata: Metadata = {
  title: "Jotwhen: jot it, say when",
  description: "Write a note the way you would say it. If there is a time in the sentence, Jotwhen finds it and reminds you. Free, open source, on your own computer.",
};

const Fact = ({ title, children }: { title: string; children: ReactNode }) =>
  <li><i className="unset" aria-hidden/><div><h3>{title}</h3><p>{children}</p></div></li>;

export default function Welcome() {
  return <main className="welcome">
    <header>
      <span className="font-editorial"><span className="brand-mark"/>Jotwhen</span>
      <Link href="/">Open your inbox</Link>
    </header>
    <TryIt>
      <Fact title="Your notes stay with you">They go into one file on your own computer. There is no account to make, and Jotwhen does not track you.</Fact>
      <Fact title="You see the time before you save">If it read you wrong, change it there. If you ask for a reminder and forget to say when, it asks.</Fact>
      <Fact title="No AI needed">Finding the time is ordinary code. If you want summaries, connect an AI you already use. The text of a note marked Raw Only is never sent.</Fact>
      <Fact title="It gets out of the way">On Linux, Alt+N opens a small box over whatever you are doing. On Windows and macOS you write in the browser.</Fact>
      <Fact title="It costs nothing">Free and open source, under the MIT licence. You need Node.js 22 or newer. Then run <code>npm run setup</code> in the project folder.</Fact>
    </TryIt>
    <footer><Link href="/">Open your inbox</Link></footer>
  </main>;
}
