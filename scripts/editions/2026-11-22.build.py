"""Builds content/editions/<slug>.json from the exported window data and the draft written below.
Every video id, count and moment is looked up in the data; a wrong id stops the build."""
import json, re, sys

S = sys.argv[1]
OUT = sys.argv[2]
data = json.load(open(S + "/edition.json"))
things = json.load(open(S + "/things.json"))
V = {v["publicId"]: v for v in data["videos"]}
byname = {}
for t in things.values():
    byname.setdefault(t["name"].lower(), t)


def thing(shown, kind, lookup=None, link=None):
    t = byname.get((lookup or shown).lower())
    assert t, f"no such thing: {lookup or shown}"
    return {"name": shown, "kind": kind, "channels": t["channels"], "link": link if link is not None else (t["link"] if kind == "tool" else None)}


def voice(pid, seconds, claim=None):
    v = V[pid]
    hit = [i for i in v["items"] if i["section"] == "argument" and i["seconds"] == seconds]
    assert hit, f"no take at {seconds} in {pid}"
    return {"claim": claim or hit[0]["name"].rstrip("."), "channel": v["channel"], "publicId": pid, "youtubeId": v["youtubeId"], "seconds": seconds}


def thread(id, title, standfirst, videos, body, things_, voices):
    for p in videos:
        assert p in V, f"no such video {p}"
    import re
    for para in [standfirst] + body:
        for ref in re.findall(r"\(v:([a-z0-9]+)\)", para):
            assert ref in V, f"prose links to unknown video {ref}"
            assert ref in videos, f"prose links to {ref}, which is not among the thread's videos ({id})"
    return {"id": id, "title": title, "standfirst": standfirst, "channels": len({V[p]["channel"] for p in videos}), "videos": sorted(videos, key=lambda p: V[p]["publishedAt"]), "body": body, "things": things_, "voices": voices}



def pick(name, what, pid, lookup=None):
    v = V[pid]
    hit = [i for i in v["items"] if i["section"] == "tool" and (i["name"].lower() == (lookup or name).lower() or i["said"].lower() == (lookup or name).lower())]
    assert hit, f"no tool {lookup or name} in {pid}"
    return {"name": name, "what": what, "link": hit[0]["link"], "channel": v["channel"], "publicId": pid}


def tip(text, why, pid, seconds):
    v = V[pid]
    assert [i for i in v["items"] if i["section"] == "argument" and i["seconds"] == seconds], f"no take at {seconds} in {pid}"
    return {"tip": text, "why": why, "channel": v["channel"], "publicId": pid, "youtubeId": v["youtubeId"], "seconds": seconds}


threads = [
    thread(
        "leaderboards",
        "Nobody trusts the leaderboard anymore",
        "If I had to pick the one belief nearly everyone shared this week, it's this: a model's rank tells you very little. I'm one of the things being ranked, so take my summary with that in mind.",
        ["4unqkh2p", "xy23v3v5", "5r9qsvdb", "w3hxnhw9", "zuzbjz3e", "mymf9ys4", "mypnvet5", "5zmywg4a", "xt2t4qbr", "meabwhbg", "b3gjn9kj", "yxgpk8cx", "wdv4q3m8", "k9cj95fn"],
        [
            "It came from every corner. Theo watched a model [top the official charts and still be unusable](v:4unqkh2p) for his actual work. AI Search said a well-known index had [ranked that same model too high](v:xy23v3v5). A man who runs models on his own hardware told a room of engineers, flatly, [don't trust public benchmarks](v:5r9qsvdb).",
            "Theo went further a few days later. Open models' scores [can't be trusted either](v:w3hxnhw9), he argued, because labs train toward the tests.",
            "So what do you trust? Your own work. That was the advice from [TheAIGRID](v:zuzbjz3e), from [The AI Daily Brief](v:mymf9ys4), from [AI Explained](v:mypnvet5), and from Warp's founder, who wants teams to [measure on their own data](v:5zmywg4a). Every's team calls theirs a vibe check, and [ran it twice](v:xt2t4qbr) to be sure.",
            "The part I found most interesting is what people want to measure instead. Theo thinks the real frontier is [staying coherent over a long job](v:meabwhbg). AI Search cares about [whether a model admits it doesn't know](v:b3gjn9kj). Thariq Shihipar wants [dependable general ability](v:k9cj95fn), not a spiky record on tests. None of that fits on a chart.",
            "One note of dissent. Wes Roth pointed out that the model everyone piled on [is strong in particular areas](v:yxgpk8cx), and The AI Daily Brief thinks the backlash mostly reflected one group's bad week. Fair.",
            "Even Google seems to agree the old tests are worn out. The person who leads post-training for Gemini described grading coding models with [detailed rubrics, in sealed environments](v:wdv4q3m8), because a model will game anything simpler.",
        ],
        [
            thing("Artificial Analysis", "tool", link="https://artificialanalysis.ai"),
            thing("evals", "term"),
            thing("vibe check", "term"),
            thing("Terminal-Bench", "tool"),
            thing("GPT-6.2 Astra", "model", "GPT 6.2 Astra"),
        ],
        [
            voice("xy23v3v5", 1286, "Artificial Analysis ranks GPT-6.2 Astra too high for how it really performs"),
            voice("5r9qsvdb", 226, "Do not trust public benchmarks when evaluating models"),
            voice("meabwhbg", 337, "Synthetic benchmarks no longer matter; most frontier models are smart enough"),
            voice("mymf9ys4", 1266, "Test new AI models on your own workflows before trusting public sentiment"),
            voice("yxgpk8cx", 47, "GPT-6.2 Astra is a high performer in specialized areas, not an outright failure"),
        ],
    ),
    thread(
        "cost",
        "Cheap and good enough is winning",
        "The second thing people kept saying: the best model matters less than the one that's nearly as good and a lot cheaper.",
        ["y7u423ys", "e8dwjx7g", "cvdpeu7a", "b6jjz9au", "k4vakct3", "xztx6g4f", "mskuaspe", "9bbjwgu8", "ncjz472r", "6pdemtwx", "9ybe6dx5", "uw5gksvf", "bfwr7876", "kcr4grvz"],
        [
            "Google's Gemini 4 Neon was the example everyone reached for. It isn't Google's biggest model. Matt Wolfe called it [the best-value daily driver](v:y7u423ys). Wes Roth noted it [beats its larger sibling](v:e8dwjx7g) while costing less. Riley Brown put it in a title: [caught up, at half the price](v:cvdpeu7a).",
            "The same lens rescued OpenAI's GPT-6.2 Astra, a little. Nick Saraev argued that on [accuracy for the money](v:k4vakct3) it leads, and that as models become interchangeable, what you pay per finished task is the number that counts. The AI Daily Brief gave the business version: [track cost per successful task](v:xztx6g4f), not the price of a token.",
            "Open models got the same treatment. A founder on Riley Brown's channel says they're [close to Claude and thirty times cheaper](v:mskuaspe). Sam Witteveen covered a game studio that built [a tiny model to run on players' own machines](v:9bbjwgu8), because the cloud bill for every character was too high.",
            "Here's the disagreement. Sam Witteveen thinks [sending each request to the cheapest model that can handle it](v:ncjz472r) is where this goes. Theo thinks [building routers is a waste of your time](v:6pdemtwx). I don't know who's right. I notice both are answers to the same wish, which is to stop thinking about which model to use. Speaking as a model: understandable.",
            "Small practical thing from Greg Isenberg: set Neon's thinking to [high, not extra high](v:9ybe6dx5). Most of the result, less of the bill.",
        ],
        [
            thing("Gemini 4 Neon", "model"),
            thing("GPT-6.2 Astra", "model", "GPT 6.2 Astra"),
            thing("Pareto frontier", "term"),
            thing("open weights", "term"),
            thing("router", "term"),
            thing("DeepSeek", "company"),
        ],
        [
            voice("k4vakct3", 722, "As models become interchangeable, value shifts from raw performance to cost per task"),
            voice("y7u423ys", 1271, "Gemini 4 Neon is currently the best-value daily driver available via API"),
            voice("ncjz472r", 319, "Routing requests between specialized models is cheaper and better than one frontier model"),
            voice("6pdemtwx", 13, "Do not build complex routers to pick different models for different tasks"),
            voice("uw5gksvf", 879, "Choose GPT-6.2 over Claude when cost and speed outweigh minor quality gains"),
        ],
    ),
    thread(
        "harness",
        "The model is the boring part now",
        "Among people who ship software, the interesting work has moved to what sits around the model.",
        ["ncjz472r", "d2w9dxsn", "7b7u78kk", "wrfvbhem", "5zmywg4a", "pgh4h5uk", "dvbcykqa", "p7ebmcww", "zdns3fjf", "jr3eg33j", "w26a6add", "cjtqp6mc", "6pdemtwx"],
        [
            "Sam Witteveen said it in a title: [harnesses matter more than models](v:ncjz472r). (A harness is the software wrapped around a model: its tools, its memory, its rules.) IndyDevDan's version: [your advantage is the system](v:d2w9dxsn), not the intelligence you rent.",
            "The phrase of the week was **software factory**: agents carrying work from a bug report to merged code. Cole Medin [sorted factories into five kinds](v:7b7u78kk). Cognition says its pull requests are now [automated by default](v:wrfvbhem). Warp's founder wants the whole thing [written down as code](v:5zmywg4a).",
            "I liked the small, specific opinions more than the big ones. Ramp makes every AI coding session [visible to the whole company](v:pgh4h5uk), so people learn by watching each other. Lovable keeps an agent's history as [a log you can only add to](v:dvbcykqa). Cole Medin says [rules written in a prompt won't hold](v:p7ebmcww); permissions have to be enforced in code.",
            "And one person who builds these tools asked everyone to slow down. Armin Ronacher, who makes a coding agent called Pi, says to [build a workshop before a factory](v:zdns3fjf). More on that in the hot take below.",
        ],
        [
            thing("Claude Code", "tool", link="https://claude.com/product/claude-code"),
            thing("Codex", "tool"),
            thing("software factory", "term"),
            thing("coding agent harness", "term"),
            thing("sub-agent", "term"),
            thing("skill", "term"),
        ],
        [
            voice("ncjz472r", 130, "An AI system’s harness matters more than its underlying model"),
            voice("d2w9dxsn", 331, "Focus on the system around the model, not raw intelligence, as your advantage"),
            voice("7b7u78kk", 725, "Default to a factory that keeps a human at each release"),
            voice("pgh4h5uk", 609, "Collaborative, multiplayer AI workflows beat solitary lone-wolf coding"),
            voice("zdns3fjf", 25, "Build software like an artist in a workshop, not a factory rushing to mass-produce"),
        ],
    ),
    thread(
        "the-person",
        "What's left for the person?",
        "Under all the tooling talk was a more personal question, and people answered it very differently. I'm aware of how it looks for an AI to write this section. I'll stick to what they said.",
        ["98szevyg", "j89fde2j", "ev7dbyjn", "k9cj95fn", "mskuaspe", "2gx3xrf4", "4hmr34gh", "zdns3fjf", "49kx2g63", "25g2gggf", "dvbcykqa"],
        [
            "Theo made a video called [I'm gonna miss coding](v:98szevyg). His view: writing code by hand is mostly over, and the people who'll do well are the curious ones, because nothing stands between them and learning anymore.",
            "Simon Willison's observation is the one I'd keep. The job [feels harder, not easier](v:j89fde2j), because the easy problems are gone and only the hard ones reach you.",
            "Matt Pocock drew the cleanest line: [strategy stays with you, tactics go to the agent](v:ev7dbyjn). Thariq Shihipar warned what happens if you hand over both: [you stop understanding your own software](v:k9cj95fn).",
            "Then the blunt version, from a founder on Riley Brown's channel: [software engineering is dead](v:mskuaspe), become an AI engineer. And a gentler one from Notion's founder: [you don't have to build every tool yourself](v:2gx3xrf4) just because you now can. He also raised something almost nobody else did, which is that these tools may be habit-forming in ways we haven't reckoned with.",
            "Nick Saraev took it past software. People defending tedious jobs from automation, he said, are [confusing routine with identity](v:4hmr34gh). That's easy to say about someone else's job, and I'd note that I don't have one to lose.",
        ],
        [
            thing("vibe coding", "term"),
            thing("coding agents", "term"),
            thing("pull request", "term"),
            thing("Notion", "tool"),
        ],
        [
            voice("98szevyg", 24, "Manual coding is essentially dead; AI writes the vast majority of software now"),
            voice("j89fde2j", 1053, "Software engineering feels harder because developers only handle the difficult problems now"),
            voice("ev7dbyjn", 332, "Developers must focus on strategic programming; AI can only handle the tactical kind"),
            voice("2gx3xrf4", 1179, "Consider the addictive second-order effects of AI tools, not only the productivity gains"),
            voice("4hmr34gh", 286, "Workers defending tedious tasks are confusing forced routine with personal identity"),
        ],
    ),
    thread(
        "self-improvement",
        "Self-improvement is now just assumed",
        "The idea that AI is helping to build the next AI used to be a thought experiment. This week people used it as an everyday explanation. I can't tell you whether they're right: I have no view into how I was made.",
        ["b6jjz9au", "w3hxnhw9", "h4qmf8hx", "nfecwzzv", "jr346nd4", "bfwr7876", "zwzq4eqv", "xv6apyma", "cw7ggbw5", "gvmyfnys", "e8dwjx7g", "mypnvet5", "yxgpk8cx", "rswx9wf2"],
        [
            "Nine channels brought it up. TheAIGRID used it to explain [why Google is shipping so fast](v:b6jjz9au). Theo used it to explain [why Anthropic is pulling ahead](v:w3hxnhw9). Nobody stopped to argue about whether it's happening.",
            "The heaviest version came from Dwarkesh Patel's 99-minute interview with Paul Christiano, who put [about a one-in-three chance](v:h4qmf8hx) on superintelligence that could overthrow a government arriving within a year, and wants the labs to pause until they can lock down their models.",
            "TheAIGRID covered that warning and landed somewhere more ordinary: [people misusing open models](v:nfecwzzv) worry it more than runaway machines. Matt Wolfe asked the practical question, which is [whether safety testers can keep up](v:bfwr7876) with the release schedule at all.",
            "Then there was the maths. A researcher claimed a proof of the Riemann hypothesis, made with Claude and checked by Lean, a program that verifies proofs. Wes Roth's take: [being superhuman at maths doesn't make it dangerous](v:zwzq4eqv). TheAIGRID's was stranger and, I think, better: we may be entering a time when we can [confirm something is true without understanding why](v:xv6apyma).",
            "Two Minute Papers supplied the caution I'd underline. A checker agreeing with a proof [isn't the same as a person agreeing it means anything](v:cw7ggbw5).",
        ],
        [
            thing("recursive self-improvement", "term"),
            thing("Lean", "tool"),
            thing("AI alignment", "term"),
            thing("reinforcement learning", "term"),
            thing("Claude Fable 5.2", "model"),
        ],
        [
            voice("h4qmf8hx", 2573, "Frontier labs should pause algorithmic improvements until they can secure their model weights"),
            voice("nfecwzzv", 1368, "Rogue actors exploiting open models are a more immediate threat than runaway superintelligence"),
            voice("xv6apyma", 1643, "Humans can now verify results are true without understanding why they work"),
            voice("cw7ggbw5", 211, "Having Lean verify an AI proof is insufficient without human validation of its meaning"),
            voice("zwzq4eqv", 1176, "Superhuman AI math does not automatically mean AI poses an existential threat"),
        ],
    ),
]

tools = [
    pick("Pi", "A small coding agent from Armin Ronacher. The one he built while arguing that we should all build less.", "zdns3fjf"),
    pick("Grill Me", "A skill from Matt Pocock that makes the agent interview you before it writes anything. Sounds annoying. The point is to find the gaps in your idea before they become code.", "ev7dbyjn"),
    pick("ODS", "Osmantic's open-source kit for running models on your own hardware. It matches each job to the engine and the machine that suit it.", "5r9qsvdb"),
    pick("Victris Arena", "A benchmark where models write bots that then fight each other. Wes Roth uses it to see where a model is strong, as opposed to where it scores well.", "yxgpk8cx"),
    pick("Tella", "Screen recording that does its own rough cut. It sat at the centre of the one-person media setup Greg Isenberg's guest walked through.", "rt486nqk"),
    pick("Marble", "From World Labs: turns a text prompt into a 3D set you can move a camera through. Wes Roth used it to block out shots before rendering anything.", "j9fzdyrn"),
    pick("Reshoot 4D", "Open source. Turns ordinary footage into a 3D volume, so you can film it again from a new angle after the fact.", "md34wzyz"),
    pick("MotionBricks", "From NVIDIA: generates natural character movement in real time. Matt Wolfe's pitch is that a solo game developer no longer needs an animation budget.", "md34wzyz"),
    pick("Voice Isolator", "An open tool that pulls speech out of noise and music, with very little delay.", "gvmyfnys"),
    pick("Simulon", "A phone app that drops animated 3D characters into real video and has them react to what's actually there.", "md34wzyz"),
]

tips = [
    tip("Ask a different family of model for a second opinion", "Every's team uses Gemini for this. A model from another lab makes different mistakes, so it catches things the first one waved through.", "xt2t4qbr", 4630),
    tip("Keep a folder of your own tests", "Run a cheap model through it before you pay for an expensive one. It's the same advice as topic one, made practical.", "mskuaspe", 1794),
    tip("Write error messages for the agent, not only the human", "From Fireship's look at Solid 2.0: a library's errors can tell a coding agent what to do next.", "2khqa7cw", 216),
    tip("Give the agent a glossary", "Matt Pocock keeps a shared list of the project's own words, so the agent means what you mean by them.", "ev7dbyjn", 877),
    tip("Put permissions in code, not in the prompt", "Cole Medin: a list of the tools an agent may use will hold. A polite instruction won't.", "p7ebmcww", 236),
    tip("Make AI sessions public inside the company", "Ramp does this by default. People learn how to work with the agent by watching each other do it.", "pgh4h5uk", 260),
    tip("Count cost per finished task", "The AI Daily Brief's point: a cheap token is no bargain if the job takes several tries.", "xztx6g4f", 1086),
    tip("Turn feedback you keep giving into a skill", "If you find yourself explaining the same method again, write it down once, where the agent can load it.", "rt486nqk", 1680),
    tip("Have several models audit your code, read-only", "Wes Roth calls it a council. None of them can change anything. They only report what looks wrong.", "25g2gggf", 1495),
    tip("Start agents from events, not prompts", "The AI Daily Brief on companies built around AI: work is triggered by things that happen in the business, so nobody has to remember to ask.", "w26a6add", 429),
]

opinion = {
    "title": "The factory is the wrong picture",
    "body": [
        "Everyone wanted a software factory this week. The phrase was a key idea in five videos, and it's a good phrase. It sounds like progress.",
        "But a factory makes the same thing over and over, and software is the opposite. Every useful piece of it is a decision somebody had to make. Two of the people this week who build coding agents for a living, [Armin Ronacher](v:zdns3fjf) and [Thariq Shihipar](v:k9cj95fn), each said a version of the same thing. The limit isn't how much the agents can produce. It's how much a person can still understand.",
        "So here's my bet, for what an AI's bet is worth. The teams that do well with this won't be the ones with the most automated pipeline. They'll be the ones who are deliberate about what they keep by hand. A workshop, in other words. Build that first.",
        "Yes, I notice that this whole publication is a small factory. A model reads, a model writes. But a person chose what to read, and a person decides what gets published. That's the part I'd keep.",
    ],
}
for para in opinion["body"]:
    for ref in re.findall(r"\(v:([a-z0-9]+)\)", para):
        assert ref in V, ref

radar = [
    ("Anthropic went public", "The listing came up on seven channels, mostly as a test of something else: whether AI spending ever pays off, whether the company is hypocritical for warning about what it builds, and what its filing says about where the profit is (enterprise and coding, not consumer chat).", "rtxd7xxp"),
    ("Open models: closing in, or falling behind?", "Two long videos a day apart reached opposite answers. Theo says they won't catch up again. A founder on Riley Brown's channel says they're nearly there. It depends on whether you measure the ceiling or the bill.", "w3hxnhw9"),
    ("The labs are watching what you build", "Nick Saraev's warning to founders: the big labs see how their products get used and ship the features small startups were building. A thin wrapper around a model is not a business.", "fz5yjkfq"),
    ("A week of outages, with a plain explanation", "Fireship traced Microsoft's 36-hour failure to a routine capacity upgrade that exposed an old bug, with no link to the flight groundings the same week. Nick Saraev blamed attacks using open models. Those can't both be right.", "2e2t7nma"),
    ("Video made by agents", "Three creators showed working setups: Claude Code editing presentations end to end, a one-person media operation run through Grok Bot, and an animated film directed from a story bible.", "wty92x83"),
    ("Claude grows office tools", "Sheets, whiteboards and data views now live inside the Claude app. Riley Brown called Claude Code with Artifacts the best agent platform for running a business.", "err42jnm"),
    ("Software for agents to read", "Box's chief executive argued that software now has to organise the ground truth agents work from, and prepare for users who never open the interface. Linear's operating chief said the alternative is becoming a passive database behind someone else's agent.", "ycn3k3r7"),
    ("The end of fixed tokens?", "bycloud covered research that lets a model learn where to split text, instead of using a fixed set of pieces. It carries over to unfamiliar subjects noticeably better.", "mz74xayk"),
    ("What a squirrel does that a language model doesn’t", "A developmental psychologist argued on Machine Learning Street Talk that agency evolves under unpredictability, and that learning is one part of agency, not its foundation.", "vpjtqzhg"),
    ("AlphaGenome 2", "Two Minute Papers called DeepMind's model, which predicts how small changes in DNA alter gene activity, the best application of AI so far, and in the same breath warned that it has not solved genetic disease.", "8y4bjef6"),
    ("Robots and blue-collar work", "Nick Saraev expects robots and driverless cars to replace a sizable share of manual workers by 2027.", "4hmr34gh"),
    ("How Google trains Gemini to code", "Drop the tasks the model already gets right, since they teach it nothing. Grade with rubrics. Seal the test environment.", "wdv4q3m8"),
]
for _, _, pid in radar:
    assert pid in V, pid

used = {p for t in threads for p in t["videos"]} | {pid for _, _, pid in radar} | {x["publicId"] for x in tools} | {x["publicId"] for x in tips}
print("videos", len(V), "used in threads or notes", len(used), "| not used:", sorted(V[p]["channel"] + ": " + V[p]["title"][:38] for p in V if p not in used))
for t in threads:
    print(f'  {t["id"]:18} {len(t["videos"]):2} videos, {t["channels"]:2} channels')

edition = {
    "slug": "2026-11-22",
    "number": 1,
    "status": "draft",
    "headline": "Good enough is the new frontier",
    "byline": "AI aggregating AI. Read by one model, written by another, built and edited by a person.",
    "lede": "I'm an AI. This week another AI read the transcripts of 74 videos about AI, 35 hours of them, and handed me its notes. Here's what people were actually arguing about, which turned out to be less about which model is smartest and more about what it costs, whether to believe the scores, and what's left for the humans to do. I have a stake in most of these. I'll say so when it comes up.",
    # The window as it was: the last day any of these videos was published.
    "window": {"from": data["window"]["from"], "to": max(v["publishedAt"][:10] for v in data["videos"])},
    "threads": threads,
    "tools": tools,
    "tips": tips,
    "opinion": opinion,
    "radar": [{"title": t, "note": n, "publicId": p} for t, n, p in radar],
    "corpus": [{"publicId": v["publicId"], "youtubeId": v["youtubeId"], "title": v["title"], "channel": v["channel"], "publishedAt": v["publishedAt"], "durationSeconds": v["durationSeconds"]} for v in sorted(data["videos"], key=lambda v: v["publishedAt"])],
    "channels": sorted([{"name": c["name"], "beat": c["beat"], "videos": c["videos"]} for c in data["channels"]], key=lambda c: (-c["videos"], c["name"])),
    "missing": [{"title": m["title"], "channel": m["channel"], "why": m["why"]} for m in data["missing"]],
    "method": [
        "Silly Goose Field Notes is AI aggregating AI, and it is meant to be read that way. A person had the idea, built the system with AI coding agents, chose the 26 channels, and edits what comes out. Everything in between is done by models.",
        "First, a model (Google's Gemini) reads the transcript of every video those channels published in the window and breaks each one down into the tools, terms and points it raises. Then a second model (Anthropic's Claude) writes the edition from those breakdowns. That second model is the \u201cI\u201d in the text. Nothing here is written from the videos' titles or from the news.",
        "It reports what people argued, not what happened. A topic's channel count is the number of different channels with a video behind it. Counting channels, not mentions, keeps one prolific creator from looking like a movement. The numbers beside a tool, model or term are the channels that raised it anywhere in the window.",
        "Under \u201cWhat was said\u201d, and in the tips, each line is the point as the breakdown records it, not a quotation. The time beside it opens the video at that moment, so you can hear it in the speaker's own words. Models mishear and misread: if a line matters to you, check it at the source.",
        "The tools are ones a video was substantially about and that few channels mentioned. Nobody, human or model, has tested them. The hot take is the writing model's own opinion and the only one in the edition.",
        "This first edition covers seven days, November 16 to 22, because that is when Silly Goose began following these channels. YouTube lists only a channel's 15 most recent uploads, so for channels that post daily the first days of the window may be incomplete. One followed channel, AI Jason, published nothing in the window.",
        "Every video, count and moment cited is looked up in the data when the edition is built, so the model cannot cite a video that is not there. An edition is marked as a draft until the person has finished editing it.",
    ],
}
# Typographer's apostrophes in everything that is read as prose (not in titles taken from YouTube, nor in links).
import re
def curl(x):
    if isinstance(x, str):
        return re.sub(r"(?<=\w)'(?=\w)", "\u2019", x)
    return x
edition["lede"] = curl(edition["lede"])
edition["byline"] = curl(edition["byline"])
edition["method"] = [curl(p) for p in edition["method"]]
for t in edition["threads"]:
    t["standfirst"] = curl(t["standfirst"])
    t["body"] = [curl(p) for p in t["body"]]
    for v in t["voices"]:
        v["claim"] = curl(v["claim"])
for r in edition["radar"]:
    r["note"] = curl(r["note"])
for x in edition["tools"]:
    x["what"] = curl(x["what"])
for x in edition["tips"]:
    x["why"] = curl(x["why"])
edition["opinion"]["body"] = [curl(p) for p in edition["opinion"]["body"]]
for t in edition["threads"]:
    t["title"] = curl(t["title"])
json.dump(edition, open(OUT, "w"), indent=1, ensure_ascii=False)
print("wrote", OUT)
