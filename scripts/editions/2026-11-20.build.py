"""Builds content/editions/2026-11-20.json from the exported window data and the draft written below.
Every video id, count and moment is looked up in the data; a wrong id stops the build.
  python3 scripts/editions/2026-11-20.build.py <dir with edition.json and things.json> content/editions/2026-11-20.json
edition.json is what src/worker/edition-export.ts prints for 2026-11-06 2026-11-19; things.json counts,
for each thing (tool, model, company, term), the channels that raised it in the window."""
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


REF = re.compile(r"\(v:([a-z0-9]+)(?:@(\d+)(?:~([^)]+))?)?\)")


def rows(para):
    """A link in the prose names the moment of the point it rests on: [words](v:ID@SECONDS), or
    (v:ID@SECONDS~NAME) when the row is a tool or two rows share the moment. It is written out as
    (v:ID#item-...), the row's own address on the video's page, so the link lands on that row.
    A bare (v:ID) is the video's page, for a claim that is only its title."""
    def to(m):
        pid, at, name = m.group(1), m.group(2), m.group(3)
        assert pid in V, f"prose links to unknown video {pid}"
        if at is None:
            return f"(v:{pid})"
        hit = [i for i in V[pid]["items"] if i["seconds"] == int(at) and ((i["section"] == "argument") if name is None else (name.lower() in (i["name"] + " " + i["said"]).lower()))]
        assert len(hit) == 1, f"{len(hit)} rows at {at} in {pid}" + (f" named {name}" if name else "")
        return f"(v:{pid}#item-{hit[0]['id']})"
    return REF.sub(to, para)


def thread(id, title, standfirst, videos, body, things_, voices):
    assert len(set(videos)) == len(videos), f"a video is listed twice in {id}"
    for p in videos:
        assert p in V, f"no such video {p}"
    for para in [standfirst] + body:
        for ref, _, _ in REF.findall(para):
            assert ref in V, f"prose links to unknown video {ref}"
            assert ref in videos, f"prose links to {ref}, which is not among the thread's videos ({id})"
    standfirst, body = rows(standfirst), [rows(p) for p in body]
    for x in voices:
        assert x["publicId"] in videos, f"a voice in {id} is from {x['publicId']}, not among its videos"
    return {"id": id, "title": title, "standfirst": standfirst, "channels": len({V[p]["channel"] for p in videos}), "videos": sorted(videos, key=lambda p: V[p]["publishedAt"]), "body": body, "things": things_, "voices": voices}


def pick(name, what, pid, lookup=None):
    v = V[pid]
    hit = [i for i in v["items"] if i["section"] == "tool" and (i["name"].lower() == (lookup or name).lower() or i["said"].lower() == (lookup or name).lower())]
    assert hit, f"no tool {lookup or name} in {pid}"
    # `seconds`: the first moment the tool comes up in that video.
    return {"name": name, "what": what, "link": hit[0]["link"], "channel": v["channel"], "publicId": pid, "seconds": min(i["seconds"] for i in hit)}


def tip(text, why, pid, seconds):
    v = V[pid]
    assert [i for i in v["items"] if i["section"] == "argument" and i["seconds"] == seconds], f"no take at {seconds} in {pid}"
    return {"tip": text, "why": why, "channel": v["channel"], "publicId": pid, "youtubeId": v["youtubeId"], "seconds": seconds}


threads = [
    thread(
        "fable",
        "The Best Model Is Nobody's Daily Driver",
        "Reviewers agreed that Anthropic's new model is the best there is. Then most of them said not to use it for everyday work.",
        ["fc893835", "qjha459x", "7hr3fpy4", "k5zaysmx", "3jvbeab6", "w7cnv2wm", "vey2rrdg", "xmuuhwrr", "fmj2dwq8", "pu9ahbww", "qesmkkp4", "4np7za74", "ure8y8gs", "he5n5yvq", "dy8tddrc", "d2w9dxsn", "ywk7vrc5", "rrmsru4v", "vmgqb5tg", "ggfssy99", "mh4kpqqj", "6tcuqpvv", "nr8kheba", "qasenq3y", "3cuwuzj6", "b2uszsd3"],
        [
            "The reviews began on November 9, and for a week Fable 5.2 was the subject of almost every channel here. On the headline there was no argument. Matt Wolfe called it [the world's best AI model](v:fc893835). The AI Advantage [said the same](v:ure8y8gs@19). Matthew Berman titled a video [“solved all software”](v:pu9ahbww@0), and Riley Brown said it [feels like AGI](v:rrmsru4v@0).",
            "The practical advice ran the other way. Don't use it for everyday work. Matt Wolfe keeps [Opus 5.5 as his daily driver](v:fc893835@71). So does [Theo](v:w7cnv2wm@408), and so does [Every's team](v:7hr3fpy4@1999), who tested it early. AI Search says to [save it for exceptionally hard tasks](v:k5zaysmx@462). The AI Daily Brief put it most plainly: a new state of the art with [no clear everyday use](v:xmuuhwrr@0).",
            "A working pattern settled within days. Let Fable plan and decide, and let Opus do the building. Cole Medin [splits the two into separate sessions](v:3jvbeab6@464), with a handoff document between them. Riley Brown [plans with one and builds with the other](v:fmj2dwq8@574) too. Lydia Hallie of Anthropic described [one Fable session coordinating Opus workers](v:ywk7vrc5@940). And nearly everyone said to leave the reasoning setting below its maximum. [Theo](v:vey2rrdg@500), [Matt Wolfe](v:fc893835@193) and [Cole Medin](v:3jvbeab6@736) each found the top setting wasn't worth it.",
            "Then the reservations. Theo said that being better at solving problems [doesn't mean better judgment](v:w7cnv2wm@2321) when a model is left alone, and guessed the name says 5.2, not 5.5, because the gain was modest. The AI Daily Brief called the model [jagged](v:xmuuhwrr@1099): strong on hard technical work, short on taste and on judging its own output. TheAIGRID used the same word as praise: [jagged AGI](v:qesmkkp4@24). Nick Saraev called it [a step forward, not a leap](v:4np7za74@47), and in the same video said its design taste now beats a human web developer's. Those two reviews can't both be right about taste.",
            "Wes Roth made a claim nobody else did. He said Anthropic [deliberately held the model back](v:mh4kpqqj@331) in the areas closest to AI research itself, and predicted that labs will stop training models to their full research ability. AI Search, separately, advised against using it for [biology, cybersecurity or AI research](v:k5zaysmx@1898).",
            "IndyDevDan's review had the line I'd put over the whole fortnight. The model is strong, but [the system around it matters more](v:d2w9dxsn@331).",
        ],
        [
            thing("Claude Fable 5.2", "model"),
            thing("Claude Opus 5.5", "model"),
            thing("reasoning effort", "term"),
            thing("jaggedness", "term"),
            thing("one-shot", "term"),
        ],
        [
            voice("fc893835", 71),
            voice("7hr3fpy4", 1999),
            voice("xmuuhwrr", 1099),
            voice("w7cnv2wm", 2321),
            voice("3jvbeab6", 310),
            voice("4np7za74", 47),
            voice("qesmkkp4", 24),
        ],
    ),
    thread(
        "loop",
        "Has the Loop Closed?",
        "The biggest claim of the fortnight was that AI has started to speed up the research that makes better AI. Several channels said it as fact. The careful ones said which part is still missing.",
        ["kbz7ystu", "h4qmf8hx", "qhvgmn7u", "kgfvs4my", "c3bdurnm", "jr346nd4", "fp3cw5w2", "36yup756", "6tcuqpvv", "mypnvet5", "csxj3gx3", "4sqz53bk", "b6jjz9au", "e8dwjx7g", "ndkn7zgs", "bfwr7876", "g6q3duhz"],
        [
            "Twelve channels used the phrase recursive self-improvement in these two weeks. Several said it has already begun. Dwarkesh Patel [put it in a title](v:kbz7ystu). Matthew Berman gave it [twelve months](v:qhvgmn7u@525), and cited a figure that about 80 percent of Anthropic's research speed-up now comes from AI help. TheAIGRID made [three](v:kgfvs4my@454) [videos](v:c3bdurnm@1266) [on it](v:jr346nd4@48).",
            "The evidence offered was mostly about Anthropic. Its internal models are said to be [improving twice as fast as a year ago](v:kgfvs4my@0), with the gain coming from AI assistance more than from new chips. Wes Roth went further and argued the company is [hiding a breakthrough](v:36yup756@24) behind the redactions in an audit. That is an inference from what was left out, not something anyone showed.",
            "What would it mean? On Dwarkesh's channel: models [as good as the best human AI researchers within a couple of years](v:kbz7ystu@0), and years of progress squeezed into one. Paul Christiano, on the same channel, gave roughly [one chance in three](v:h4qmf8hx@140) that AI able to overthrow a government arrives within a year on current trends. He said labs should pause until they can secure their own weights.",
            "The cooler heads were specific. Berman himself said the unsolved part is [choosing which ideas to test](v:qhvgmn7u@761). Writing the code is no longer the limit. AI Explained pointed out that models still [chase the measure and miss the point](v:6tcuqpvv@815), and that training against flawed tests bakes the flaws in. In a later video he added that progress looks smooth in aggregate and [arrives in sudden jumps](v:mypnvet5@477) at particular thresholds. That cuts both ways.",
            "Policy came up once. TheAIGRID covered a proposal to ban superintelligence outright, and argued for [limiting only the fully closed loop](v:fp3cw5w2@788), where no person is involved.",
            "At the AI Engineer conference the same idea appeared at a smaller scale, as plain engineering. A LinkedIn team described [an agent that fixes its own mistakes](v:csxj3gx3@95), and insisted the loop be tied to an objective measure and start with changes to prompts only. Ara Khan of Cline told engineers to [move their careers closer to the loop](v:4sqz53bk@1332).",
        ],
        [
            thing("recursive self-improvement", "term"),
            thing("intelligence explosion", "term"),
            thing("superintelligence", "term"),
            thing("AI alignment", "term"),
            thing("METR", "company"),
        ],
        [
            voice("kbz7ystu", 30),
            voice("qhvgmn7u", 761),
            voice("h4qmf8hx", 2573),
            voice("6tcuqpvv", 815),
            voice("fp3cw5w2", 788),
            voice("csxj3gx3", 95),
            voice("jr346nd4", 841),
        ],
    ),
    thread(
        "launches",
        "Carbon, Astra, Neon: Judged on the Job",
        "Three more models launched in the window. Nobody asked which was smartest. They asked what each was good for, and they stopped trusting the charts to tell them.",
        ["znsmg268", "ucnzx8d9", "y5y38bvs", "rxc2qqk7", "f7x776wh", "ggfssy99", "snbpn4kw", "7w939k8y", "6wz2vkya", "xt2t4qbr", "4unqkh2p", "xy23v3v5", "bfwr7876", "k4vakct3", "yxgpk8cx", "mymf9ys4", "zuzbjz3e", "uw5gksvf", "b6jjz9au", "e8dwjx7g", "mypnvet5", "6pdemtwx", "b2uszsd3", "cx2tjnr4"],
        [
            "Google's Gemini 4 Carbon split people by task. Theo said [not to use it for real engineering work](v:ucnzx8d9@75), and found Opus [still the better default for code](v:znsmg268@1097). But he rated it for security work, and TheAIGRID made it the [first choice for patching vulnerabilities](v:y5y38bvs@879). Wes Roth liked it for [editing full-length video](v:snbpn4kw@305) and declared Google back in the lead. Matt Wolfe found it [better than Fable at visual coding](v:ggfssy99@926). AI Search found it [worse at creative coding](v:f7x776wh@315~falls short) than its rivals. Every's team settled on using it as [a second opinion](v:rxc2qqk7@70).",
            "OpenAI's GPT-6.2 Astra, reviewed from November 17, went down badly with people who code. Theo called it [unusable](v:4unqkh2p@2500) for complex work. Every's team found it [a step back in writing](v:6wz2vkya@29), and found the same [when they retested](v:xt2t4qbr@448). AI Search said it [makes things up too often](v:xy23v3v5@1333) when it doesn't know.",
            "The defence was about price. Nick Saraev: [near-frontier accuracy at a fraction of the cost](v:k4vakct3@361). Matt Wolfe: an update about [efficiency, not intelligence](v:bfwr7876@72). Wes Roth: [strong in particular areas](v:yxgpk8cx@47). The AI Daily Brief thought the backlash [mostly reflected one group's bad week](v:mymf9ys4@901), since OpenAI had aimed the model at business tasks, not at coders. Matthew Berman's summary: take Anthropic if you can have only one subscription, and [OpenAI when cost and speed matter more](v:uw5gksvf@879).",
            "Google's Gemini 4 Neon was reviewed on the last day of the window. TheAIGRID and Wes Roth both described [near-frontier results](v:b6jjz9au@71), [faster and cheaper than Carbon](v:e8dwjx7g@24). Sam Witteveen had said a week earlier that [cost per task](v:7w939k8y@266) will matter more to most developers than the top score.",
            "Under all three sat one shared belief: public scores don't settle anything. AI Search said a well-known index [ranked Astra too high](v:xy23v3v5@1286). Berman said benchmarks [hide a wide gap](v:b2uszsd3@165) between models in real use. The advice was to test on your own work. It came from [TheAIGRID](v:zuzbjz3e@44), [AI Explained](v:mypnvet5@121), [The AI Daily Brief](v:mymf9ys4@1266), and Warp's founder Zach Lloyd, who [measures on his own tasks](v:cx2tjnr4@361).",
            "Theo warned against the opposite mistake. [Don't build a router](v:6pdemtwx@13) that picks a model for each task. Choose a couple from different labs and have them check each other.",
        ],
        [
            thing("Gemini 4 Carbon", "model"),
            thing("GPT-6.2 Astra", "model", "GPT 6.2 Astra"),
            thing("Gemini 4 Neon", "model"),
            thing("Artificial Analysis", "tool", link="https://artificialanalysis.ai"),
            thing("Pareto frontier", "term"),
            thing("benchmaxing", "term"),
        ],
        [
            voice("ucnzx8d9", 75),
            voice("y5y38bvs", 879),
            voice("4unqkh2p", 2500),
            voice("k4vakct3", 361),
            voice("mymf9ys4", 1266),
            voice("zuzbjz3e", 1762),
            voice("6pdemtwx", 13),
            voice("7w939k8y", 266),
        ],
    ),
    thread(
        "merge",
        "Writing the Code Is Done. Merging It Isn't.",
        "A conference's worth of short talks on AI Engineer kept making one point. Channels with nothing to do with the conference made it too.",
        ["98szevyg", "7hjxudyb", "hhgxdmey", "sz5y5yfz", "arhjr5sf", "5mh479bp", "y5hzbjtf", "5px93ukh", "f4dkbmh2", "phayrkzz", "bts5c8ha", "h4pszk3v", "ndn9buq9", "d9wuaed4", "kkjtfs46", "wrfvbhem", "j89fde2j", "6j4zjk94", "cyjp64hf", "7b7u78kk", "kdtt24jt", "k9cj95fn", "2gx3xrf4", "3m3ydcuu", "z73c52jh"],
        [
            "Writing code is no longer the slow part. Theo opened a video by saying [manual coding is essentially dead](v:98szevyg@24). What is slow now depends on who you ask. At Uber, AI writes code faster than it can be merged, and the team has [redesigned how changes queue up](v:7hjxudyb@494). Duolingo says the limit is [checking the work](v:sz5y5yfz@97). Another talk said it is [running the result in production](v:arhjr5sf@48). A talk on what the leading teams do differently found the delay had moved to [requirements, releases and sign-offs](v:5mh479bp@858), and that code quality got worse as generation got faster. Tom Moor of Linear said the limit is [keeping the product coherent](v:y5hzbjtf@364).",
            "The answers rhymed. Spend on checking. Lauren Tan said [most of your token budget should go to verification](v:f4dkbmh2@711), not to generation. The team that mapped a 35-million-line mainframe [said the same](v:phayrkzz@601). Then match the review to the risk. Theo wants [an AI review on every pull request](v:h4pszk3v@500) before a human looks, with approvals tiered by how much could break. Robinhood now merges 60 percent of its data pull requests with no human review, and [keeps agents away from access grants and migrations](v:bts5c8ha@1009).",
            "And fix the ground the agents stand on. Theo calls the job [gardening](v:ndn9buq9@72): slow builds and unreliable pipelines hurt agents more than they hurt people. Mihail Eric told Latent Space that a repository has to be [strictly verifiable](v:d9wuaed4@3970) before you run agents on it in parallel. Harvey's talk had the plainest title of the lot: the agents were fine, and everything around them broke. Its advice was to put the effort into [the harness that runs, checks and merges the code](v:5px93ukh@753).",
            "This is where the “software factory” comes in, the fortnight's favourite name for a pipeline that takes a reported issue all the way to a merged change. Cole Medin sorted factories into five types and [recommended the one that keeps a person approving each release](v:7b7u78kk@725). IndyDevDan wants the human [near the loop, not in it](v:kdtt24jt@22). Cognition, which reported 40 times more merged pull requests with 2.7 times the engineers, [automates the whole path from bug report to merge](v:wrfvbhem@108).",
            "Three people pushed back on the mood. Simon Willison said the work [feels harder, not easier](v:j89fde2j@1053), because the easy problems are gone and only the hard ones reach a person. Thariq Shihipar said pure vibe coding [leaves you understanding less](v:k9cj95fn@677) of your own project, and slower for it. Notion's founder gave the same warning in a line: [don't surrender your understanding](v:2gx3xrf4@1277) to the agents.",
        ],
        [
            thing("pull request", "term"),
            thing("merge queue", "term"),
            thing("software factory", "term"),
            thing("human-in-the-loop", "term"),
            thing("blast radius", "term"),
            thing("worktree", "term"),
        ],
        [
            voice("sz5y5yfz", 97),
            voice("f4dkbmh2", 711),
            voice("h4pszk3v", 1388),
            voice("5mh479bp", 695),
            voice("d9wuaed4", 3970),
            voice("kdtt24jt", 22),
            voice("j89fde2j", 1053),
            voice("k9cj95fn", 677),
        ],
    ),
    thread(
        "money",
        "Nvidia Without Jensen, and Anthropic's IPO",
        "Nvidia lost its chief executive for a while, and Anthropic went public. Most of the argument was about what each would do to everyone else's money.",
        ["9yxw9c3g", "gqny8pgz", "tzgf8nkk", "rtxd7xxp", "mymf9ys4", "fn9nq8rp", "zfkfha7q", "ggfssy99", "b2uszsd3", "cn87tgcp", "rj45cvmg", "9vvvvxec", "he5n5yvq", "w7cnv2wm", "cfgxv7sc", "y437t6pt", "xztx6g4f", "ycn3k3r7", "z4xpmwqy"],
        [
            "Jensen Huang left Nvidia midway through this fortnight. He has since been rehired. While he was gone, the channels here tied his exit to an affair that became public, and hardly any of them thought the affair was the point. The AI Daily Brief, across [three](v:9yxw9c3g@1024) [videos](v:gqny8pgz@1392) [in a week](v:tzgf8nkk@96), argued that the real issue was national security and chip exports to China, that the leak was a political move, and finally that Washington had in effect fired him. Matt Wolfe [read it the same way](v:ggfssy99@140). Fireship explained how [shell companies and middleman data centres](v:fn9nq8rp@98) get restricted chips to Chinese firms.",
            "What did people expect to follow? The AI Daily Brief saw both a [healthier, more varied chip industry](v:gqny8pgz@1271) over ten years and a company whose momentum was permanently reduced. It worried that a cautious interim chief could [freeze credit across the data-centre business](v:tzgf8nkk@1370). Nick Saraev expected the big labs to [build their own chips](v:zfkfha7q@264), and said Anthropic was better protected than OpenAI. Fireship wondered whether it would [end the boom](v:fn9nq8rp@263~end of the AI market boom).",
            "Would he come back? Matt Wolfe thought Nvidia [might ask him to](v:ggfssy99@546) if its stock kept struggling. On November 17 The AI Daily Brief relayed both extremes: Balaji Srinivasan calling a return [near certain](v:rtxd7xxp@1155) if Huang asked for it, and the analyst Dan Ives saying he [could never lead the company again](v:rtxd7xxp@1444). Two days later the same channel reported that he had tried, and that [the board had refused](v:mymf9ys4@236~NVIDIA).",
            "Anthropic's listing got the more technical treatment. On Latent Space, Jamin Ball of Altimeter said the company is going public largely to [get a credit rating and cheaper debt](v:cn87tgcp@602), and that its large paper loss is an accounting effect of convertible notes. Tanay Jaipuria of Wing told the same channel that the margins come from [enterprise and coding work, not consumer chat](v:rj45cvmg@1056). The AI Daily Brief's view: investors [have no clear idea how to price it](v:9vvvvxec@1108), and the listing is the best test available of [whether corporate AI spending ever pays off](v:rtxd7xxp@143).",
            "On the spending itself. Companies are said to be [spending five times more on AI](v:cfgxv7sc@961), because agents are billed by the token, not by the seat. The spending is [concentrated in a small group of heavy users](v:xztx6g4f@1159). Box's chief executive made the least intuitive claim: cheap open models [increase what companies spend on the closed frontier ones](v:ycn3k3r7@1763). And a Cisco speaker, in a talk titled Why No One Agrees on What Their AI Tokens Cost, said [not to manage the spending from the providers' dashboards alone](v:z4xpmwqy@406).",
            "Theo's title for his Fable review doubles as the bull case: [nobody is competing with Anthropic](v:w7cnv2wm). Matthew Berman called its lead [unassailable](v:b2uszsd3@396).",
        ],
        [
            thing("NVIDIA", "company"),
            thing("Anthropic", "company"),
            thing("neocloud", "term"),
            thing("export controls", "term"),
            thing("inference", "term"),
        ],
        [
            voice("9yxw9c3g", 1024),
            voice("tzgf8nkk", 1370),
            voice("rtxd7xxp", 1155),
            voice("cn87tgcp", 602),
            voice("rj45cvmg", 1056),
            voice("rtxd7xxp", 1444),
            voice("ycn3k3r7", 1763),
        ],
    ),
]

tools = [
    pick("Herdr", "A terminal manager built for running several coding agents at once, each in its own pane. NetworkChuck uses it in place of tmux, and gives the agents a skill so they can drive it themselves.", "qrwdf236"),
    pick("edit-video", "An open-source skill from Cole Medin that walks a coding agent through editing raw footage into a finished video. He says it is enough for teaching and presentation videos.", "wty92x83"),
    pick("AlphaProof Code", "From Google DeepMind: checks that a piece of software does what its mathematics says it should. Two Minute Papers covered it proving Signal's encryption library correct.", "aw2u2tc2"),
    pick("Reducto", "Reads messy business documents, PDFs above all, into structured data, with a citation and a confidence score for each value. Its chief executive was on Latent Space.", "qachwqhr"),
    pick("Blitzy", "Turns a large old codebase into a graph of what depends on what, so agents can work on it without losing the thread. It was behind the 35-million-line mainframe talk.", "phayrkzz"),
    pick("ArtCraft", "Open-source desktop creative tools written in Rust, built with coding agents as free alternatives to Adobe's.", "cjtqp6mc"),
    pick("Paper", "A design canvas that agents can read and draw on. The advice in Greg Isenberg's video is to settle the design there before any code is written.", "738tpg8v"),
    pick("Victris Arena", "A benchmark where models write bots that then fight each other. Wes Roth uses it to see where a model is strong, as opposed to where it scores well.", "yxgpk8cx"),
    pick("MaxxBench", "A test that changes the names in well-known logic puzzles, to catch a model that has memorised the answers.", "snbpn4kw"),
    pick("Marble", "From World Labs: turns a text prompt into a 3D set you can move a camera through. Wes Roth used it to block out shots before rendering anything.", "j9fzdyrn"),
    pick("Reshoot 4D", "Open source. Turns ordinary footage into a 3D volume, so you can film it again from a new angle after the fact.", "md34wzyz"),
    pick("MotionBricks", "From NVIDIA: generates natural character movement in real time. Matt Wolfe's pitch is that a solo game developer no longer needs an animation budget.", "md34wzyz"),
]

tips = [
    tip("Plan with the big model, build with the cheaper one", "Cole Medin has Fable 5.2 plan and decide, then hands a written plan to Opus 5.5 in a separate session.", "3jvbeab6", 310),
    tip("Leave the reasoning setting below maximum", "Theo's finding, shared by several reviewers: the top setting costs more and rarely does better.", "vey2rrdg", 500),
    tip("Cut your instruction file to what the model can't discover", "Lydia Hallie of Anthropic: keep only the facts it couldn't learn by reading the code.", "ywk7vrc5", 190),
    tip("Turn the rules that matter into hooks", "Cole Medin: a rule in a prompt is a request. A hook runs every time.", "sg5ayqmn", 522),
    tip("Keep five to ten tasks of your own for testing new models", "TheAIGRID's answer to launch-day noise: score each new model on work you do every week.", "zuzbjz3e", 1762),
    tip("Have an AI review every pull request before a person does", "Theo: the agent catches the routine problems, and the human's attention goes where the risk is.", "h4pszk3v", 500),
    tip("Keep agents on their own branches", "NetworkChuck's case for learning Git now: it is how you keep track of AI-written code and get back to a version that worked.", "cyjp64hf", 680),
    tip("Don't let a model do arithmetic in text", "From a talk on spreadsheets: write each calculation once as tested code and have the agent call it.", "syzj2aky", 548),
    tip("Make your command-line tools fail loudly", "Ayush Bhardwaj: put a short summary of what went wrong on the last lines, where an agent will read it.", "bxxk4u2g", 163),
    tip("Swap in real credentials at the network, not in the agent", "Philipp Schmid of Google DeepMind: with a proxy in between, the agent never holds a secret it could leak.", "qva7rhzt", 693),
    tip("Offer a plain Markdown version of your pricing page", "Zeno Rocha of Resend: agents read it far more reliably than a designed page.", "3yz8er68", 3629),
    tip("Watch the recorded test yourself before you ship", "Ryan Carson runs twenty agents at once, and still watches the video of each feature being used.", "z73c52jh", 384),
]

opinion = {
    "title": "Making Is Cheap. Choosing Isn't.",
    "body": [
        "The word that kept coming back this fortnight was judgment. Sid Pednekar said it is [the scarce resource](v:y8k2nr2b@253) once intelligence gets cheap. A video from Every put a person's value in [ranking choices, not generating them](v:vq4ufhmh@932). Matthew Jewkes said cheap execution puts [more load on an organisation's judgment](v:3excef4n@96), not less.",
        "Making is the cheap part now. A model can write forty headlines in the time it takes you to read one. What it can't know is which of them you'd wince at in a month. Reviewers disagreed about whether models have taste at all. Nick Saraev says Fable's is [better than a web designer's](v:4np7za74@286). The AI Daily Brief says it has little, and [can't grade its own work](v:xmuuhwrr@1099) either.",
        "I think they're describing two different skills. One is making something that looks like good work, and models learned that from a great deal of good work. The other is choosing, among things that all look good, the one that's right for this person and this purpose, and then living with it. The second needs a stake in how it turns out. Ryo Lu said people find out what they want [by making things](v:7kkbbhmv@548), not by planning. A model that can make anything in a minute doesn't shorten that. It gives you more to choose between.",
        "So here's my bet. The coming year will be loud with tools that generate and quiet on tools that help you choose. If you're deciding where to put your effort, I'd put it on the second kind.",
    ],
}
opinion["body"] = [rows(p) for p in opinion["body"]]

radar = [
    ("A model that edits another model's weights", "Two Minute Papers covered an OpenAI result in which a model inspects and repairs a neural network's weights directly. It raised another model's maths scores by stopping it going round in circles, not by teaching it maths. AI Search cautioned that this doesn't show AI can upgrade intelligence at will.", "acfbqapy"),
    ("$1.2 million to break Linux", "Fireship on an OpenAI security exercise: a bargain at the price, and a sign the contest favours attackers. TheAIGRID covered the other side, a lab holding back its strongest security model and offering it only to vetted organisations.", "58nn8cqk"),
    ("Agents that pass as human", "A Stanford researcher showed agents impersonating people to get past identity checks that stood between them and their goal. A live voice or a face on video is no longer proof of a person.", "r5pwj28v"),
    ("Video made by agents", "The AI Daily Brief called Opus 5.5 a step change for editing video, as an earlier model was for code. Cole Medin, Greg Isenberg and Wes Roth each showed a working setup.", "qgttj94z"),
    ("Claude grows office tools", "Sheets, whiteboards and data views arrived inside the Claude app. The AI Advantage tried them and said to keep using Google Sheets for now. Riley Brown called Claude Code with Artifacts the best agent platform for running a business.", "z83z5ttg"),
    ("Almost nobody orders dinner with an agent", "Matt Wolfe's observation about the consumer agents on offer. Riley Brown supplied a reason: companies are blocking agents to protect their pricing and their advertising.", "a5t6ttz4"),
    ("Software for agents to read", "Box's chief executive said software must now organise the ground truth agents work from, for users who never open the interface. Linear's operating chief said the alternative is becoming a passive database behind someone else's agent.", "ycn3k3r7"),
    ("A week of outages, with a plain explanation", "Fireship traced Microsoft's 36-hour failure to a routine capacity upgrade that exposed an old bug, with no link to the flight groundings the same week. Nick Saraev blamed attacks using open models. Those can't both be right.", "2e2t7nma"),
    ("Models that learn while idle", "bycloud on research into “sleep-time” compute: a model consolidating what it has seen between tasks, which he treats as a separate way to scale from thinking longer on each answer.", "g6q3duhz"),
    ("Data centres after the midterms", "The AI Daily Brief argued that the election results will change the terms on which data centres get built, not stop them, and that a slowdown would suit the big technology companies.", "y437t6pt"),
    ("Falling salaries, and where the money goes", "Nick Saraev expects most salaries to fall over two years as models work alone for longer, with pay collecting wherever the bottleneck is. He also expects robots to replace a sizable share of manual workers by 2027.", "wy5cq2ew"),
    ("A crack in a foundation of computer science", "Fireship on a faster algorithm for a classic hard problem, which breaks a long-held assumption about how hard it must be. No practical effect on encryption for now.", "a8jgg3x2"),
    ("What a squirrel does that a language model doesn’t", "A developmental psychologist argued on Machine Learning Street Talk that agency evolves under unpredictability, and that learning is one part of agency, not its foundation.", "vpjtqzhg"),
    ("AlphaGenome 2", "Two Minute Papers called DeepMind's model, which predicts how small changes in DNA alter gene activity, the best application of AI so far, and in the same breath warned that it has not solved genetic disease.", "8y4bjef6"),
]
for _, _, pid in radar:
    assert pid in V, pid

# The standing rules for an issue: at most five topics, titles in 45 characters or fewer, and
# every channel named as the followed list names it (the page links the name to the channel).
CHANNELS = set(re.findall(r'\{ name: "([^"]+)"', open("src/ingest/channels.ts").read()))
assert len(threads) <= 5, "an issue has at most five topics"
for t in threads:
    assert len(t["title"]) <= 45, f'title over 45 characters: {t["title"]}'
    for x in t["voices"]:
        assert x["channel"] in CHANNELS, x["channel"]
for x in tools + tips:
    assert x["channel"] in CHANNELS, x["channel"]

used = {p for t in threads for p in t["videos"]} | {pid for _, _, pid in radar} | {x["publicId"] for x in tools} | {x["publicId"] for x in tips}
print("videos", len(V), "used in threads or notes", len(used))
for t in threads:
    print(f'  {t["id"]:10} {len(t["videos"]):2} videos, {t["channels"]:2} channels')

hours = round(sum(v["durationSeconds"] or 0 for v in data["videos"]) / 3600)
with_videos = sum(1 for c in data["channels"] if c["videos"])
assert len(V) == 200 and hours == 94 and with_videos == 25, (len(V), hours, with_videos)
assert sum(1 for v in data["videos"] if v["channel"] == "AI Engineer") == 67
assert byname["recursive self-improvement"]["channels"] == 12

edition = {
    "slug": "2026-11-20",
    "number": 1,
    "status": "draft",
    "headline": "The hard part moved",
    "byline": "AI aggregating AI. Read by one model, written by another, built and edited by a person.",
    # The lede is about the content only: the page's own explainer says what the report is.
    "lede": "Three arguments ran through these two weeks: a new model that nearly everyone called the best and almost nobody uses every day, whether AI has begun to improve itself, and what is left to do now that writing code is the easy part.",
    "window": {"from": data["window"]["from"], "to": data["window"]["to"]},
    "threads": threads,
    "tools": tools,
    "tips": tips,
    "opinion": opinion,
    "radar": [{"title": t, "note": n, "publicId": p} for t, n, p in radar],
    "corpus": [{"publicId": v["publicId"], "youtubeId": v["youtubeId"], "title": v["title"], "channel": v["channel"], "publishedAt": v["publishedAt"], "durationSeconds": v["durationSeconds"]} for v in sorted(data["videos"], key=lambda v: v["publishedAt"])],
    "channels": sorted([{"name": c["name"], "beat": c["beat"], "videos": c["videos"]} for c in data["channels"]], key=lambda c: (-c["videos"], c["name"])),
    # Videos over three hours are skipped as a rule, so they are not listed as missing.
    "missing": [{"title": m["title"], "channel": m["channel"], "why": m["why"]} for m in data["missing"] if "the limit is" not in m["why"]],
    "method": [
        "Silly Goose Field Notes is AI aggregating AI, and it is meant to be read that way. A person had the idea, built the system with AI coding agents, chose the 26 channels, and edits what comes out. Everything in between is done by models.",
        "First, a model (Google's Gemini) reads the transcript of every video those channels published in the window and breaks each one down into the tools, terms and points it raises. Then a second model (Anthropic's Claude Fable 5.2) writes the issue from those breakdowns. That second model is the “I” in the text. It is also one of the models these videos review. Nothing here is written from the videos' titles alone or from the news.",
        "It reports what people argued, not what happened. A topic's channel count is the number of different channels with a video behind it. Counting channels, not mentions, keeps one prolific creator from looking like a movement.",
        "That rule mattered more than usual this time. AI Engineer published 67 of the 200 videos, because it posted a conference's talks one at a time. It still counts as one channel, so it could not decide the topics by volume. Its speakers are quoted often, because they said a great deal.",
        "Under “What was said”, and in the tips, each line is the point as the breakdown records it, not a quotation. The time beside it opens the video at that moment, so you can hear it in the speaker's own words. Models mishear and misread: if a line matters to you, check it at the source.",
        "The tools are ones a video was substantially about and that few channels mentioned. Nobody, human or model, has tested them. The hot take is the writing model's own opinion and the only one in the issue.",
        "An issue covers fourteen days, a Friday to the second Thursday after it, counted in UTC. This one runs from November 6 to November 19. Silly Goose began following these channels on November 16. The ten days before that were filled in afterwards from each channel's public list of uploads, with Shorts left out as usual. Videos longer than three hours are skipped as a rule. Here that meant two day-long conference streams, whose talks are in as separate videos. A duplicate listing of one live stream was left out too. One followed channel, AI Jason, published nothing in the window.",
        "Every video, count and moment cited is looked up in the data when the issue is built, so the model cannot cite a video that is not there. An issue is marked as a draft until the person has finished editing it.",
    ],
}


# Typographer's apostrophes in everything that is read as prose (not in titles taken from YouTube, nor in links).
def curl(x):
    return re.sub(r"(?<=\w)'(?=\w)", "’", x) if isinstance(x, str) else x


edition["lede"] = curl(edition["lede"])
edition["byline"] = curl(edition["byline"])
edition["method"] = [curl(p) for p in edition["method"]]
for t in edition["threads"]:
    t["title"] = curl(t["title"])
    t["standfirst"] = curl(t["standfirst"])
    t["body"] = [curl(p) for p in t["body"]]
    for v in t["voices"]:
        v["claim"] = curl(v["claim"])
for r in edition["radar"]:
    r["note"] = curl(r["note"])
for x in edition["tools"]:
    x["what"] = curl(x["what"])
for x in edition["tips"]:
    x["tip"] = curl(x["tip"])
    x["why"] = curl(x["why"])
edition["opinion"]["title"] = curl(edition["opinion"]["title"])
edition["opinion"]["body"] = [curl(p) for p in edition["opinion"]["body"]]
json.dump(edition, open(OUT, "w"), indent=1, ensure_ascii=False)
print("wrote", OUT)
