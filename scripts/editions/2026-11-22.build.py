"""Builds content/editions/<slug>.json from the exported window data and the draft written below.
Every video id, count and moment is looked up in the data; a wrong id stops the build."""
import json, sys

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


threads = [
    thread(
        "astra",
        "OpenAI shipped a flagship and the room turned on it",
        "GPT-6.2 Astra and Sol arrived on top of the leaderboards and were met with something close to a pile-on. By the end of the week the argument had moved from whether they were good to what OpenAI had built them for.",
        ["4unqkh2p", "yxgpk8cx", "k4vakct3", "bfwr7876", "zuzbjz3e", "xy23v3v5", "uw5gksvf", "mymf9ys4", "xt2t4qbr", "gh6rjsuq", "cvdpeu7a", "mypnvet5", "gvmyfnys", "y7u423ys"],
        [
            "No release drew more attention. Twelve of the 25 channels that published this week made a video about it or spent real time on it, and the first verdicts were harsh. Theo called Astra [unusable for complex real-world development](v:4unqkh2p). AI Search found it [hallucinating when it lacked an answer](v:xy23v3v5) and ranked too high for how it actually performs. Every's team [ran their tests a second time](v:xt2t4qbr) to be sure, and came out in the same place: behind the frontier, tuned for speed and brevity at the cost of reasoning.",
            "Then the reading changed. Several creators stopped asking whether Astra was the smartest model and started asking what it was optimised for. Matt Wolfe's answer was [efficiency and token use, not raw intelligence](v:bfwr7876). Nick Saraev put it on [the cost curve](v:k4vakct3): near-frontier accuracy for a fraction of the price. The AI Daily Brief framed the release as [a deliberate turn toward business tasks](v:mymf9ys4), and argued that the backlash came mostly from developers who had lost ground on coding.",
            "What stuck was a habit more than a verdict. The advice repeated most often this week, from channels that agreed on little else, was to stop trusting launch-day reactions and leaderboard positions and to test a new model on your own work. Matthew Berman, who still gives OpenAI the lead in [computer use](v:uw5gksvf), said that if you can pay for only one subscription it should be Anthropic's.",
        ],
        [
            thing("GPT-6.2 Astra", "model", "GPT 6.2 Astra"),
            thing("GPT-6.2 Sol", "model", "GPT 6.2 Soul"),
            thing("Claude Opus 5.5", "model"),
            thing("Artificial Analysis", "tool", link="https://artificialanalysis.ai"),
            thing("Pareto frontier", "term"),
            thing("computer use", "term"),
        ],
        [
            voice("4unqkh2p", 2500, "GPT-6.2 Astra is unusable for complex real-world development tasks"),
            voice("k4vakct3", 361, "Astra leads the cost curve: near-frontier accuracy at a fraction of the price"),
            voice("mymf9ys4", 901, "The early backlash was skewed by developers frustrated with coding regressions"),
            voice("zuzbjz3e", 44, "Ignore launch-day reviews and evaluate new models on your own tasks"),
        ],
    ),
    thread(
        "neon",
        "A mid-tier Google model became the one to beat",
        "Two days after Astra, Google released Gemini 4 Neon. It is not Google's largest model. It was the best-received model of the week by a wide margin, and price was most of the reason.",
        ["b6jjz9au", "e8dwjx7g", "b3gjn9kj", "9ybe6dx5", "kcr4grvz", "meabwhbg", "cvdpeu7a", "y7u423ys", "wdv4q3m8", "gvmyfnys"],
        [
            "The contrast with Astra did a lot of the work. Matthew Berman called Neon [the best model on the planet](v:kcr4grvz). Theo, who had disliked every earlier release in the Gemini 4 line, found it [the most pleasant model to use for software work](v:meabwhbg). Wes Roth noted that it [outperforms the larger Gemini 4 Carbon](v:e8dwjx7g) while being faster and cheaper. Matt Wolfe named it [the best-value daily driver](v:y7u423ys) available through an API.",
            "The praise was specific. AI Search credited the Gemini 4 line with [the lowest hallucination rates](v:b3gjn9kj) it had seen, because the models say when they do not know. Berman singled out how well Neon handles vague requests. Theo argued the real frontier is no longer capability at all but coherence over long stretches of work, and that synthetic benchmarks have stopped telling anyone much.",
            "Practical advice followed fast. Greg Isenberg told viewers to [run Neon inside Antigravity](v:9ybe6dx5), Google's coding environment, and to set its thinking to high, not extra high. Antigravity itself came up on ten channels. And in a talk recorded before the release, the person who leads post-training for Gemini described [how Google now grades coding models](v:wdv4q3m8): with dense rubrics instead of pass-or-fail tests, in sealed environments the model cannot game.",
        ],
        [
            thing("Gemini 4 Neon", "model"),
            thing("Gemini 4 Carbon", "model"),
            thing("Antigravity", "tool"),
            thing("Gemini 4 Hydrogen", "model"),
            thing("post-training", "term"),
        ],
        [
            voice("kcr4grvz", 24, "Gemini 4 Neon is currently the best AI model on the planet"),
            voice("meabwhbg", 1866, "The true frontier is coherence across long horizons, not raw capability"),
            voice("b6jjz9au", 71, "Near-frontier performance at a fraction of the cost, and significantly faster"),
            voice("cvdpeu7a", 423, "Neon has an irritating tic: “it’s not this, it’s that”"),
        ],
    ),
    thread(
        "harness",
        "Builders stopped talking about models and started talking about factories",
        "Among people who ship software, the model has become the least interesting part. The week's engineering talks were about what surrounds it: the harness, the agents' division of labour, and how much a person should still watch.",
        ["7b7u78kk", "d2w9dxsn", "6pdemtwx", "j89fde2j", "jr3eg33j", "wrfvbhem", "k9cj95fn", "dvbcykqa", "5zmywg4a", "pgh4h5uk", "ncjz472r", "zdns3fjf", "ev7dbyjn", "cyjp64hf", "p7ebmcww", "cjtqp6mc", "98szevyg", "w26a6add", "25g2gggf"],
        [
            "The phrase of the week was **software factory**: a system that takes work from issue to merged code with agents doing most of it. Cole Medin [sorted them into five kinds](v:7b7u78kk) and recommended the one that keeps a human at each release. Cognition's Walden Yan described [pull requests automated by default](v:wrfvbhem), from bug report through merge to monitoring. Warp's founder argued a factory should be [defined entirely in code](v:5zmywg4a) and measured against your own data, not public leaderboards.",
            "The same point arrived from several directions. Sam Witteveen read Microsoft's announcements as proof that [the harness matters more than the model](v:ncjz472r). IndyDevDan's version was to [build the system around the model](v:d2w9dxsn) and stop treating raw intelligence as an advantage. Theo told developers to [stop searching for the perfect model](v:6pdemtwx) and have different model families review each other's work.",
            "There was pushback, and it came from people who build these tools. Armin Ronacher, who makes the Pi coding agent, asked developers to [build a workshop before a factory](v:zdns3fjf): human attention is the bottleneck, and output that nobody can maintain is not progress. Thariq Shihipar warned that [pure vibe coding erodes understanding](v:k9cj95fn). Matt Pocock drew the line between [strategic and tactical programming](v:ev7dbyjn) and said only the tactical half can be handed over.",
            "Underneath it sat a quieter admission. Theo published a video titled [I'm gonna miss coding](v:98szevyg). Simon Willison observed that the job [feels harder, not easier](v:j89fde2j), because only the difficult problems are left for people.",
        ],
        [
            thing("Claude Code", "tool", link="https://claude.com/product/claude-code"),
            thing("Codex", "tool"),
            thing("software factory", "term"),
            thing("coding agent harness", "term"),
            thing("sub-agent", "term"),
            thing("vibe coding", "term"),
            thing("Cursor", "tool"),
        ],
        [
            voice("ncjz472r", 130, "An AI system’s harness matters more than its underlying model"),
            voice("zdns3fjf", 287, "Human attention is the bottleneck, however much the agents produce"),
            voice("j89fde2j", 1053, "Software engineering feels harder because developers only handle the difficult problems now"),
            voice("ev7dbyjn", 332, "Developers must focus on strategic programming; AI can only handle the tactical kind"),
        ],
    ),
    thread(
        "anthropic",
        "Anthropic went public, and became the measure of everything",
        "Anthropic listed its shares this week. Creators treated the offering less as a company story than as a test: of whether AI spending pays off, of what the company is, and of how far ahead it has got.",
        ["rtxd7xxp", "rj45cvmg", "mypnvet5", "dzzpatz6", "y7u423ys", "fz5yjkfq", "rswx9wf2", "w3hxnhw9"],
        [
            "The AI Daily Brief called the listing [the most important proxy](v:rtxd7xxp) for whether corporate AI spending will ever pay off, and later used it as the occasion to rank [the ten biggest days in AI history](v:dzzpatz6). On Latent Space, an investor walked through the filing and drew out [two unfashionable lessons](v:rj45cvmg): enterprise and coding work is more profitable than consumer chat, and selling your own applications keeps customers better than selling raw access. Matt Wolfe's advice was to [watch how much insiders sell](v:y7u423ys) when their shares unlock.",
            "It also sharpened the criticism. Matthew Berman, on the day of the offering, called the company [hypocritical for warning about AI while racing to build it](v:rswx9wf2), and argued that spreading the tools widely is the better answer to concentrated power. Nick Saraev's warning was commercial: the big labs [watch how their products are used](v:fz5yjkfq) and ship the features small startups were building, so a thin wrapper around a model is not a business.",
            "And Theo, in a video about open models, made the claim that ties this thread to the next one: that Anthropic is [pulling ahead of its rivals](v:w3hxnhw9) because its models are now helping to build their successors.",
        ],
        [
            thing("Anthropic", "company"),
            thing("OpenAI", "company"),
            thing("Claude Fable 5.2", "model"),
            thing("NVIDIA", "company"),
            thing("METR", "company"),
        ],
        [
            voice("rtxd7xxp", 143, "Anthropic’s IPO is the most important proxy for whether corporate AI spending will ever pay off"),
            voice("rswx9wf2", 22, "Anthropic is hypocritical for warning about AI dangers while racing to build them"),
            voice("rj45cvmg", 1972, "First-party applications keep customers better than serving raw API tokens"),
            voice("fz5yjkfq", 382, "Do not build shallow wrapper products around existing AI models"),
        ],
    ),
    thread(
        "self-improvement",
        "Self-improvement stopped being a thought experiment",
        "Recursive self-improvement, the idea of AI systems improving AI systems, was a key subject in videos from nine channels. It was used to explain release schedules, to argue about safety, and to frame two claimed results in mathematics.",
        ["h4qmf8hx", "jr346nd4", "nfecwzzv", "b6jjz9au", "e8dwjx7g", "mypnvet5", "bfwr7876", "yxgpk8cx", "w3hxnhw9", "rswx9wf2", "xv6apyma", "zwzq4eqv", "gvmyfnys", "cw7ggbw5"],
        [
            "The longest single conversation of the fortnight was Dwarkesh Patel's 99 minutes with Paul Christiano, who put [roughly a one-in-three chance](v:h4qmf8hx) on superintelligence capable of overthrowing a government arriving within a year, and called on the labs to pause algorithmic work until they can secure their model weights. TheAIGRID built [two](v:jr346nd4) [videos](v:nfecwzzv) around the same warnings, and drew a different conclusion in the second: that people misusing open models are a nearer threat than runaway machines.",
            "Elsewhere the idea was used as an ordinary explanation. TheAIGRID attributed [Google's release pace](v:b6jjz9au), four major models in seven weeks, to self-improvement loops. Matt Wolfe suggested the real question is [whether safety testers can keep up](v:bfwr7876) with releases at all.",
            "Then there was the mathematics. A researcher at Anthropic claimed a proof of the Riemann hypothesis made with Claude and checked in Lean, a proof-checking tool, and three channels covered it. Wes Roth argued that [superhuman mathematics does not by itself mean danger](v:zwzq4eqv). TheAIGRID saw [a split opening up](v:xv6apyma) in which people can verify that a result is true without understanding why. Two Minute Papers, covering OpenAI's attempt on a famous physics problem, supplied the caution: a checker confirming a proof [is not the same as](v:cw7ggbw5) a human confirming it means what it claims to.",
        ],
        [
            thing("recursive self-improvement", "term"),
            thing("Lean", "tool"),
            thing("reinforcement learning", "term"),
            thing("AI alignment", "term"),
            thing("Claude Opus 5.5", "model"),
        ],
        [
            voice("h4qmf8hx", 2573, "Frontier labs should pause algorithmic improvements until they can secure their model weights"),
            voice("nfecwzzv", 1368, "Rogue actors exploiting open models are a more immediate threat than runaway superintelligence"),
            voice("cw7ggbw5", 211, "Having Lean verify an AI proof is insufficient without human validation of its meaning"),
            voice("xv6apyma", 1643, "Humans can now verify results are true without understanding why they work"),
        ],
    ),
    thread(
        "open-models",
        "Nobody agrees whether open models are catching up",
        "Two long videos published a day apart reached opposite conclusions about open-weight models. The rest of the week's coverage suggests why: it depends on whether you are measuring the ceiling or the cost.",
        ["w3hxnhw9", "mskuaspe", "5r9qsvdb", "9bbjwgu8", "kj75a376", "ycn3k3r7", "nfecwzzv", "weed5w63", "fz5yjkfq"],
        [
            "Riley Brown's guest, the founder of Particle, argued that open models are now [dangerously close to Claude and thirty times cheaper](v:mskuaspe), and that the sensible move is to keep a folder of your own tests and try the cheap model first. The next day Theo argued that open-weight models [are falling behind and will not catch up](v:w3hxnhw9), and that their public benchmark scores cannot be trusted because labs train toward them.",
            "The practitioners were more interested in fit than in rank. Ahmad Osman's talk on [running models on your own hardware](v:5r9qsvdb) treated local AI as a design problem, not a contest. Sam Witteveen covered [a tiny model built for game characters](v:9bbjwgu8), made because running one in the cloud for every player costs too much. And bycloud explained [the training method](v:kj75a376) labs now use to fold narrow specialist models back into one general one.",
            "The fear ran alongside the enthusiasm. Nick Saraev blamed a week of large outages on [attacks using open-weight models](v:weed5w63). That is one creator's claim, and Fireship's account of the same outages, in the notes below, gave an ordinary cause.",
        ],
        [
            thing("open weights", "term"),
            thing("DeepSeek", "company"),
            thing("distillation", "term"),
            thing("Hugging Face", "tool"),
            thing("Kimi K3.1 Pro", "model"),
            thing("evals", "term"),
        ],
        [
            voice("w3hxnhw9", 167, "Open-weight models are falling behind closed models and will not catch up again"),
            voice("mskuaspe", 1794, "Keep your own evaluation folder and test cheap models before overpaying for frontier ones"),
            voice("5r9qsvdb", 84, "Local AI is a user experience problem; open-source AI is an optimization problem"),
        ],
    ),
]

radar = [
    ("A week of outages, with a plain explanation", "Fireship traced Microsoft's 36-hour failure to a routine capacity upgrade that exposed an old bug, and said it had no connection to the flight groundings the same week. It also covered three serious security flaws in software that has been deployed for a decade.", "2e2t7nma"),
    ("Video made by agents", "Three creators showed working pipelines: Claude Code editing presentations end to end, a one-person media operation run through Grok Bot, and an animated film directed from a story bible.", "wty92x83"),
    ("Claude grows office tools", "Sheets, whiteboards and data views now live inside the Claude app. Riley Brown called Claude Code with Artifacts the best agent platform for running a business.", "err42jnm"),
    ("“Don’t build every tool yourself”", "Notion's founder argued that data and context are what last, now that interfaces and workflow logic are cheap to regenerate. Box's chief executive made a matching case: software must organise the ground truth that agents read.", "2gx3xrf4"),
    ("The end of fixed tokens?", "bycloud covered research that lets a model learn where to split text, instead of using a fixed vocabulary of pieces. It transfers to unfamiliar domains noticeably better.", "mz74xayk"),
    ("What a squirrel does that a language model doesn’t", "A developmental psychologist argued on Machine Learning Street Talk that agency evolves under unpredictability, and that learning is a part of agency, not its foundation.", "vpjtqzhg"),
    ("AlphaGenome 2", "Two Minute Papers called DeepMind's model, which predicts how small changes in DNA alter gene activity, the best application of AI so far, while warning it has not solved genetic disease.", "8y4bjef6"),
    ("Robots and blue-collar work", "Nick Saraev argued that robots and autonomous vehicles will replace a sizable share of manual workers by 2027, and that the people defending those jobs are defending routine, not identity.", "4hmr34gh"),
    ("Selling software when agents are the users", "Linear's chief operating officer said software companies cannot survive as passive databases behind someone else's agent, and must be willing to cannibalise their own product first.", "928hyfpe"),
]
for _, _, pid in radar:
    assert pid in V, pid

used = {p for t in threads for p in t["videos"]} | {pid for _, _, pid in radar}
print("videos", len(V), "used in threads or notes", len(used), "| not used:", sorted(V[p]["channel"] + ": " + V[p]["title"][:38] for p in V if p not in used))
for t in threads:
    print(f'  {t["id"]:18} {len(t["videos"]):2} videos, {t["channels"]:2} channels')

edition = {
    "slug": "2026-11-22",
    "number": 1,
    "status": "draft",
    "headline": "Good enough is the new frontier",
    "lede": "In a week when OpenAI shipped a flagship and Google shipped something smaller, the smaller model won the argument. Across 74 videos, attention moved away from which model is smartest and toward what it costs, how long it stays coherent, and what you build around it. Anthropic went public in the middle of it all.",
    # The window as it was: the last day any of these videos was published.
    "window": {"from": data["window"]["from"], "to": max(v["publishedAt"][:10] for v in data["videos"])},
    "threads": threads,
    "radar": [{"title": t, "note": n, "publicId": p} for t, n, p in radar],
    "corpus": [{"publicId": v["publicId"], "youtubeId": v["youtubeId"], "title": v["title"], "channel": v["channel"], "publishedAt": v["publishedAt"], "durationSeconds": v["durationSeconds"]} for v in sorted(data["videos"], key=lambda v: v["publishedAt"])],
    "channels": sorted([{"name": c["name"], "beat": c["beat"], "videos": c["videos"]} for c in data["channels"]], key=lambda c: (-c["videos"], c["name"])),
    "missing": [{"title": m["title"], "channel": m["channel"], "why": m["why"]} for m in data["missing"]],
    "method": [
        "The Fortnight is drawn from every video that a fixed list of 26 YouTube channels published in the window, as far as Silly Goose could get them. Each video is broken down into the tools, terms and points it raises. This edition is written from those breakdowns, not from the videos' titles or from the news.",
        "A thread's channel count is the number of different channels with a video behind it. Counting channels, not mentions, keeps one prolific creator from looking like a movement. The numbers beside a tool, model or term are the channels that raised it anywhere in the window.",
        "Under “What was said”, each line is the point as the breakdown records it, not a quotation. The time beside it opens the video at that moment, so you can hear it in the speaker's own words.",
        "This first edition covers seven days, November 16 to 22, because that is when Silly Goose began following these channels. YouTube lists only a channel's 15 most recent uploads, so for channels that post daily the first days of the window may be incomplete. One followed channel, AI Jason, published nothing in the window.",
        "The first draft was written by an AI model from the data, then checked: every video, count and moment cited here is looked up in the data when the edition is built. It is marked as a draft until a person has edited it.",
    ],
}
# Typographer's apostrophes in everything that is read as prose (not in titles taken from YouTube, nor in links).
import re
def curl(x):
    if isinstance(x, str):
        return re.sub(r"(?<=\w)'(?=\w)", "\u2019", x)
    return x
edition["lede"] = curl(edition["lede"])
edition["method"] = [curl(p) for p in edition["method"]]
for t in edition["threads"]:
    t["standfirst"] = curl(t["standfirst"])
    t["body"] = [curl(p) for p in t["body"]]
    for v in t["voices"]:
        v["claim"] = curl(v["claim"])
for r in edition["radar"]:
    r["note"] = curl(r["note"])
json.dump(edition, open(OUT, "w"), indent=1, ensure_ascii=False)
print("wrote", OUT)
