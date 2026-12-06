# Where Silly Goose files its tools

Silly Goose has captured hundreds of tools from the videos it analyses, but they exist only as a list on each video's page, and as a popularity ranking on Trends. Nothing says what job a tool does or where it sits among the others. This document is the framework that does: what counts as a tool, the structure tools are filed into, what is kept about each one, and how tools from past and future analyses are filed.

It was written by reading the live site. On **6 December 2026** the production database held **379 videos** with a complete analysis, from **37 channels**, published between 21 September and 6 December 2026. Between them they hold **8,407 tool mentions** (1,601 of them in a video that is about the tool, 386 because the tool paid to be there). Once the site's own nicknames and merges are applied, those mentions are **2,372 distinct things**, 1,692 of them named by one channel only. Production was read only; nothing was changed. The structure below is derived from those things, and the proof at the end files the 150 most widely seen of them into it.

Nothing here is built. There are no tables, prompts, pages or code in this document; the next card stores the structure and files every existing tool, and the browse page and the MCP come after that. Terms, tips and takes are untouched. Tools carry no logos, prices or reviews.

## The framework in short

- **What is in.** A thing enters the landscape if it is a product, service, library, language, protocol, model line, machine or benchmark that a person could choose; it is not a company, not an everyday platform, not there because it paid to be, not a single version of a model, and either a video is about it or two channels name it.
- **The structure.** Five layers, holding 26 named groups. Each group is a job someone hires a tool for, said in one line a visitor would recognise as their own need.
- **One home.** Each tool lives in exactly one group. A tool that does two jobs goes where its own description and the videos about it agree.
- **The record.** Fifteen things are kept about each tool. Ten the site already knows. Five are new: its group, its maker, the model line it is a version of, who filed it and when.
- **Order.** Inside a group, tools rank by how many different channels bring them up, then by videos.
- **Filing.** The groups are a fixed, hand-written list the model chooses from and never adds to, as the site's tags are. Existing tools are filed once; a new one is filed when its analysis finishes; an administrator can correct any of it; a tool that fits nowhere stays unplaced and is counted.
- **Change.** Groups are added, split, merged and retired by hand, on stated triggers, and the document says what happens to the tools each time.
- **The MCP's use.** The same structure answers "I am building this, what should I use": split the project into jobs, find each job's group, and return the top tools there with their evidence.

## What is in

The site's "tools" section holds more than tools. Alongside the software people would pick up it holds companies (Anthropic, Nvidia), the platforms everyone already lives on (YouTube, Slack, Netflix), and every version of every model as its own line (the site has 35 separate names for the GPT line alone). A landscape of these would be a list of everything said, not a map of what can be used. So a thing enters only when it passes all five tests below.

1. **It is something a person could choose and use.** A product, service, app, library, language, protocol, model line, chip or machine, or a benchmark. Not a company: a company is the maker of its tools, and is recorded on them, never as an entry. Not a program, an initiative or a rumour: something that cannot yet be used (an unreleased model, an access scheme) waits until it can.
2. **It is not an everyday platform.** A platform is a place people live, post and work in whatever they are building: social networks, messaging, mail, calendars, office suites, browsers, app stores, streaming, phones, tablets and the operating systems that come with them, consumer services, money. The site's Trends page already keeps a fixed list of these (`PLATFORMS` in `src/web/trends.ts`); the landscape starts from that list and adds the devices and consumer services above. It differs from Trends in two names: GitHub and GitLab are entries, because where code lives is a choice a project makes.
3. **It is not there because it paid to be.** A sponsor read counts for nothing, as on Trends. A sponsor with no other mention does not enter. One that is also named in unpaid videos enters on those alone.
4. **It is a line, not a version.** A model is entered once, by the name its maker keeps through the versions (Claude, GPT, Gemini). Each version (Claude Opus 5.5, GPT-6.2 Sol, Gemini 4 Carbon) is a release of that line: it is kept, and its evidence counts toward the line, but it is not an entry of its own. The reason is plain in the data: Claude has 39 separate names on the site, GPT 35, Qwen 32, Gemini 27, and a person who wants "a model for this" is choosing a line, not one of 35 names that change every month.
5. **The evidence clears a floor.** At least one video is about it (the site marks that as role "key"), or at least two different channels name it. One creator naming something in several videos does not clear it; one passing mention does not.

Three things to know about how the tests work. The site's list of things hidden from everyone is not used: that list exists to keep Trends readable, and it hides Claude Code, ChatGPT and Python, which a landscape must show. The extraction already throws away items it labels as asides (an everyday thing in a story, such as a bank or a phone), so they never reach the site; should one get through, it is a No. And a company is judged by what its mentions say: a name is a company when more than half of its mentions are marked as one. That is the rule Trends uses, and it has a cost: Stripe and Cloudflare are named mostly as companies, so they do not enter; their products enter when a video names the product.

### Rulings

| Thing | Enters? | Why |
|---|---|---|
| Anthropic | No | A company: 99% of its mentions are marked as one (30 channels, 202 videos). It is recorded as the maker of Claude, Claude Code, Artifacts and the rest, which are entries. |
| Claude Code | Yes | A product: 25 channels and 141 videos name it, and 62 videos are about it. It is on Trends' hide list, which the landscape ignores. Filed under 2.1 Coding agents. |
| GPT-6.2 Sol | No, on its own | A version of a model line. The site holds it as "GPT 6.2 Soul" (the spelling its first analysis settled on; the videos say "GPT-6.2 Sol"): 15 channels, 36 videos. It is carried by its line, **GPT**, which does enter (26 channels, 156 videos, under 1.1 Hosted models), and it is listed on GPT's record as a version. |
| YouTube | No | An everyday platform, on Trends' list. 25 channels and 66 videos name it, but only 2 videos are about it. |
| Slack | No | An everyday platform, on Trends' list. 21 channels and 84 videos name it; 5 are about it. |
| A video's sponsor | No for the paid mention | Take Blacksmith, a continuous-integration service: 5 videos in 3 channels, every one a sponsor read, so it has no entry. Take Granola, a meeting-notes app: 24 videos, 15 of them sponsor reads. Those 15 count for nothing, but it is also named in 9 unpaid videos in 5 channels, so it enters on those, with 5 channels and not 6. |
| A tool named once in passing | No | SciPy, a Python library, is named in one video, by one channel, as a mention. It enters if a later video is about it or a second channel names it. |

### What the tests passed over

The proof at the end walks the site's things in order of how many channels name them, until it has 150 entries. Along the way, 236 things were weighed and 150 entered. Of the rest, 41 were companies, 27 everyday platforms, 16 consumer devices, services or currencies (iPhone, Netflix, Bitcoin), and 2 were a program or an unreleased model. The 150 entries stand for 350 separate things in the site's list, because model lines take their versions with them.

## The structure

There are two levels, as in Agent Native: a few layers, each holding named groups. A layer says what kind of thing is in it; a group says what job it is hired for. Every group is defined the same way: the job in one line a visitor would recognise as their own need, what belongs, what does not (and where it goes instead), and real examples from the videos. No group is a catch-all, and a tool that fits no group is left unplaced rather than parked in one.

Groups are not defined by subject, as the site's 31 tags are ("coding" alone holds a fifth of all tools), and not by who makes the tool. They are defined by the job. The groups were derived from the tools themselves, by sorting the most widely seen tools by what each is for and splitting any pile too large to read.

### Layer 1: Models

The engines: what thinks, draws and speaks. A person picks one to run, call or fine-tune.

#### 1.1 Hosted models

- **Job:** "I need a capable model for writing, reasoning, code or fast decisions, and I am happy to rent it from the company that runs it."
- **Belongs:** A model line that its maker keeps on its own servers and sells through an app or an API, with every version of it: Claude, GPT, Gemini, Grok, the o1 line, Jev.
- **Does not belong:** Models whose weights anyone can download (1.2). The chat app or coding tool built on a model: ChatGPT is 2.3, Claude Code is 2.1. Models that only make pictures, video or sound (1.3, 1.4).
- **Examples:** Claude, GPT, Gemini, Grok, o1, Jev.

#### 1.2 Open-weight models

- **Job:** "I want a model I can download, run on my own machine or tune myself."
- **Belongs:** A model line whose weights are published, with every version of it: Qwen, Kimi, DeepSeek, GLM, Gemma, Llama, Nemotron, Amazon Ergo.
- **Does not belong:** Closed models (1.1). The place that hosts the downloads, such as Hugging Face (3.6). The software that runs them, such as Ollama or vLLM (3.6).
- **Examples:** Qwen, Kimi, DeepSeek, GLM, Gemma, Llama, Nemotron.

#### 1.3 Image and video generation models

- **Job:** "Make a picture or a video clip from a description."
- **Belongs:** A model, or a service that fronts several, whose output is images or video: GPT Image, Nano Banana, FLUX, Kling, Seedance, Stable Diffusion, Higgsfield.
- **Does not belong:** Editors that work on footage or pictures you already have (4.1, 4.2). Language models that merely accept images as input (1.1, 1.2).
- **Examples:** GPT Image, Nano Banana, FLUX, Kling, Seedance, Stable Diffusion, Higgsfield.

#### 1.4 Voice and music models

- **Job:** "Turn text into a voice or a song, or turn speech into text."
- **Belongs:** A model or service whose input or output is speech or music: Whisper, ElevenLabs, Suno, Haru 4B, and the dictation app Wispr Flow.
- **Does not belong:** Tools for cutting and mixing audio you already have (4.1).
- **Examples:** Whisper, ElevenLabs, Suno, Haru 4B, Wispr Flow.

### Layer 2: Assistants and agents

What you talk to or hand work to. These are products built on the engines in layer 1.

#### 2.1 Coding agents

- **Job:** "Have an AI write and change code in my own project."
- **Belongs:** An agent or editor whose job is to read a codebase and make changes to it: Claude Code, Codex, Cursor, Antigravity, GitHub Copilot, OpenCode, Devin, Grok Build.
- **Does not belong:** Agents that run errands across your apps rather than in a repository (2.2). Tools that build a whole app for someone who will not read the code (2.4). Editors with no AI at their centre (3.3).
- **Examples:** Claude Code, Codex, Cursor, Antigravity, GitHub Copilot, OpenCode, Devin, Grok Build.

#### 2.2 Always-on personal agents

- **Job:** "An AI that keeps working in the background across my apps and messages and does errands for me."
- **Belongs:** A personal agent that stays running and acts on its own schedule or on a message: OpenClaw, Dots, Grok Bot, Hermes, Claude Duet, Claude Cowork, Instinct.
- **Does not belong:** A chat window that answers one question at a time (2.3). An agent that works only inside a code repository (2.1).
- **Examples:** OpenClaw, Dots, Grok Bot, Hermes, Claude Duet, Claude Cowork, Instinct.

#### 2.3 Chat assistants

- **Job:** "Ask an AI a question, or give it a document, and get an answer back."
- **Belongs:** A conversational assistant that a person opens to ask and answer: ChatGPT, Meta Muse, Claude Desktop, the Gemini app, ChatGPT Work, Perplexity.
- **Does not belong:** The model underneath (1.1). Assistants that keep running by themselves (2.2).
- **Examples:** ChatGPT, Meta Muse, Claude Desktop, Gemini app, ChatGPT Work, Perplexity.

#### 2.4 App and site builders

- **Job:** "Describe an app or a site and have one running without writing it myself."
- **Belongs:** A tool that takes a description and returns something running and shareable: Artifacts, Lovable, Replit, ChatGPT Sites, Bolt.
- **Does not belong:** Agents that edit an existing codebase for a programmer (2.1). Design tools that produce pictures and layouts (4.2).
- **Examples:** Artifacts, Lovable, Replit, ChatGPT Sites, Bolt.

#### 2.5 Agent building blocks

- **Job:** "I am building my own agent and need the parts: a protocol, a framework, a harness."
- **Belongs:** A protocol or library whose users are people building agents: MCP, Pi, LangGraph, DSPy, crewAI, Google Agent Development Kit.
- **Does not belong:** The agents themselves (2.1, 2.2). General programming libraries (3.2).
- **Examples:** MCP, Pi, LangGraph, DSPy, crewAI, Google Agent Development Kit.

### Layer 3: Build and run

What you build software on, ship it with and keep it running on, down to the chips.

#### 3.1 Languages and runtimes

- **Job:** "Choose what to write the code in and what to run it on."
- **Belongs:** A programming language, or the runtime that executes it: Python, Rust, TypeScript, JavaScript, Lean, Bun, Node.js, WebAssembly, SQL.
- **Does not belong:** Libraries and frameworks written in them (3.2). The database a query language talks to (3.5).
- **Examples:** Python, Rust, TypeScript, JavaScript, Lean, Bun, Node.js.

#### 3.2 Frameworks and libraries

- **Job:** "Pre-built parts to build the app, the game or the model on."
- **Belongs:** A library or framework that a program is assembled from: Three.js, React, Next.js, Tailwind CSS, PyTorch, CUDA, nanoGPT.
- **Does not belong:** Languages (3.1). A framework whose whole point is making video, which is filed by that job (4.1). Frameworks for building agents (2.5).
- **Examples:** Three.js, React, Next.js, Tailwind CSS, PyTorch, Svelte.

#### 3.3 Editors, source control and code review

- **Job:** "Write, track, review and merge code."
- **Belongs:** Source control and its hosts, package managers, editors, terminals, the command-line tools of a developer's day, and automated code review: Git, GitHub, npm, Visual Studio Code, Warp, cURL, GitHub Actions, CodeRabbit.
- **Does not belong:** Agents that write the code (2.1). Where the finished software runs (3.4).
- **Examples:** Git, GitHub, npm, Visual Studio Code, Warp, GitHub Actions, CodeRabbit.

#### 3.4 Clouds, containers and hosting

- **Job:** "Run my software somewhere and keep it reachable."
- **Belongs:** Clouds, hosting platforms, containers, orchestration, infrastructure as code, the server operating system and the network between machines: Amazon Web Services, Vercel, Google Cloud, Docker, Kubernetes, Railway, Terraform, Linux, Tailscale.
- **Does not belong:** Databases (3.5). Services that run models for you (3.6). The chips inside the machines (3.8).
- **Examples:** Amazon Web Services, Vercel, Google Cloud, Docker, Kubernetes, Railway, Terraform.

#### 3.5 Databases and data platforms

- **Job:** "Store, query and move my data."
- **Belongs:** A database, a data platform or a pipeline that moves data between them: PostgreSQL, Supabase, Snowflake, Databricks, SQLite.
- **Does not belong:** A notes or documents app (4.3). The language used to ask the questions (3.1).
- **Examples:** PostgreSQL, Supabase, Snowflake, Databricks, SQLite.

#### 3.6 Model access and serving

- **Job:** "Call, host or compare models without owning the hardware."
- **Belongs:** A service or program that gives access to models or runs them: Hugging Face, OpenRouter, Google AI Studio, Fireworks AI, Amazon Bedrock, Ollama, vLLM.
- **Does not belong:** The models themselves (1.1, 1.2). General cloud hosting (3.4).
- **Examples:** Hugging Face, OpenRouter, Google AI Studio, Fireworks AI, Amazon Bedrock, Ollama, vLLM.

#### 3.7 Monitoring and analytics

- **Job:** "Know when my software breaks and how it is being used."
- **Belongs:** Error tracking, product analytics, tracing and alerting: Sentry, PostHog, Datadog, OpenTelemetry, PagerDuty.
- **Does not belong:** Measuring a model (group 5). Automated review of code before it ships (3.3).
- **Examples:** Sentry, PostHog, Datadog, OpenTelemetry.

#### 3.8 Chips and computers

- **Job:** "Hardware to train or run models on."
- **Belongs:** A chip, an accelerator or a computer chosen for AI work: TPU, Blackwell, GB300, Vera Rubin GPU, RTX 5090, DGX Spark, Mac Studio, Raspberry Pi.
- **Does not belong:** Everyday phones and laptops (not admitted). The software that drives the chips, which is filed by its own job (CUDA is 3.2).
- **Examples:** TPU, Blackwell, GB300, Vera Rubin GPU, RTX 5090, DGX Spark, Mac Studio, Raspberry Pi.

#### 3.9 Robots

- **Job:** "Machines that act in the physical world."
- **Belongs:** A robot, or a robot arm or humanoid that a video treats as a product: Optimus, Apollo, ATLAS, Neo.
- **Does not belong:** Models for robots, which are models (1.1, 1.2). Benchmarks that test robots (5.1).
- **Examples:** Optimus, Apollo, ATLAS, Neo.

### Layer 4: Make and work

What you produce with, and the business tools around the work.

#### 4.1 Video, audio and motion

- **Job:** "Edit, mix or produce video, audio and motion graphics."
- **Belongs:** Software for working on footage, sound or motion: Adobe Premiere, DaVinci Resolve, Adobe After Effects, Descript, FFmpeg, Remotion, CapCut, Loom.
- **Does not belong:** Models that generate clips or songs from a prompt (1.3, 1.4). Image editors (4.2).
- **Examples:** Adobe Premiere, DaVinci Resolve, Adobe After Effects, Descript, FFmpeg, Remotion, CapCut.

#### 4.2 Image, design and 3D

- **Job:** "Design, draw or model something visual: an interface, a picture, a 3D scene, a game."
- **Belongs:** Design, image, 3D and game-engine software: Blender, Adobe Photoshop, Unreal Engine, Figma, Canva, Unity, ComfyUI, Claude Design.
- **Does not belong:** Models that generate pictures from a prompt (1.3). Tools that return a working app (2.4).
- **Examples:** Blender, Adobe Photoshop, Unreal Engine, Figma, Canva, Unity, ComfyUI.

#### 4.3 Documents, charts and canvases

- **Job:** "Put information in a document, a chart or a whiteboard and keep it."
- **Belongs:** A tool for documents, spreadsheets, notes, charts and canvases that is chosen for the work, not already on everyone's computer: Claude Sheets, Claude Data, Claude Whiteboards, Obsidian, Gemini Notebook.
- **Does not belong:** The office suites everyone already has: Microsoft Word, Excel, Google Docs (everyday platforms, not admitted). Databases (3.5).
- **Examples:** Claude Sheets, Claude Data, Claude Whiteboards, Obsidian, Gemini Notebook.

#### 4.4 Sales, support, finance and HR

- **Job:** "Run the commercial side of a business: sell, support, pay, hire, comply."
- **Belongs:** Sales, support, finance, commerce, legal and hiring software: Salesforce, Ramp, HubSpot, Plaid, Shopify, Harvey, Gong, Clay, Mercor.
- **Does not belong:** Project tracking and meetings (4.5). A payments company named as a company, which is a maker and not an entry.
- **Examples:** Salesforce, Ramp, HubSpot, Plaid, Shopify, Harvey, Gong.

#### 4.5 Projects, meetings and automation

- **Job:** "Plan the work, keep notes of meetings and automate the routine."
- **Belongs:** Project trackers, meeting assistants and workflow automation: Linear, Jira, Granola, Zapier, Claude Meetings.
- **Does not belong:** Chat and email, which are everyday platforms (not admitted). Agents that act for you (2.2).
- **Examples:** Linear, Jira, Granola, Zapier, Claude Meetings.

### Layer 5: Measure

How you tell which model, or which agent, is better.

#### 5.1 Coding and agent benchmarks

- **Job:** "Judge how well a model or an agent writes and fixes software."
- **Belongs:** A published test of coding or agent ability: Terminal-Bench, FrontierCode, SWE-bench, SWE-Bench Pro, ExploitGym, AutomationBench.
- **Does not belong:** A ranking that combines many tests (5.2). A test of general reasoning or office work (5.3).
- **Examples:** Terminal-Bench, FrontierCode, SWE-bench, SWE-Bench Pro.

#### 5.2 Leaderboards and indexes

- **Job:** "See which model is ahead overall, in one place."
- **Belongs:** A leaderboard or an index that ranks models across many tests: Artificial Analysis, Epoch Capabilities Index, Arena, Vals Index.
- **Does not belong:** A single test (5.1, 5.3).
- **Examples:** Artificial Analysis, Epoch Capabilities Index, Arena, Vals Index.

#### 5.3 Reasoning and knowledge-work exams

- **Job:** "Judge how well a model reasons or does knowledge work."
- **Belongs:** A published test of general reasoning, knowledge or office work: ARC-AGI, GDPval, Remote Labor Index, Humanity's Last Exam, Agents' Last Exam, GSM8K.
- **Does not belong:** Coding tests (5.1). Rankings built from many tests (5.2).
- **Examples:** ARC-AGI, GDPval, Remote Labor Index, Humanity's Last Exam, Agents' Last Exam.

## One home

A tool lives in exactly one group, so that every tool has one obvious place and every count adds up. Most tools are unambiguous. For one that does two jobs, apply these tests in order and stop at the first that decides:

1. **Its own description.** File it under the first job its plain explanation names. The explanation is the site's existing one-line account of what it is.
2. **The videos that are about it.** If the description names two jobs, take the one that most of the videos about it (role "key") are about.
3. **The first group in this document.** If both tests tie, take the group that comes first, and put the tool on the administrator's review list.

It is never filed by who makes it, by what it costs, or by how popular it is.

Two real cases. **Remotion** is a developer framework, which would put it in 3.2, but its explanation says it exists to "build and render programmatic videos using React code", so its job is making video and it lives in 4.1. **Higgsfield** is a creative platform that "aggregates multiple image and video generation models in a single interface", so it is filed with the models it fronts, in 1.3, not with the editors in 4.1. Higgsfield also shows test 3 of the admission rule at work: 9 of its 16 videos are sponsor reads, and the entry stands on the 7 that are not.

## The record

What is kept about each tool, and where each piece comes from. "Known" means the site already holds it; "New" means it does not. For a model line the evidence fields are computed across the line and all its versions, counting each channel and each video once.

| Field | What it holds | Where it comes from | Known or new |
|---|---|---|---|
| Name | The name shown | The shared entity's `name` | Known |
| Nicknames | Every other name the videos used, and names merged in by hand | The entity's mentions and its `same_as` merges | Known |
| Link | The tool's own site, checked reachable | The entity's `link`, looked up once by enrichment | Known |
| Kind | Product or model | The extraction's `kind` on each mention (a company is not an entry) | Known |
| Explanation | One plain sentence on what it is | The extraction's `novice` text, from the newest video that is about it | Known |
| Videos and moments | Each video it appears in and the second it is said | The mention rows: video, timestamp and `context` | Known |
| Channels | How many different channels name it, not counting sponsor reads | Counted from the mention rows, as Trends does | Known |
| Videos | How many videos name it, not counting sponsor reads | Counted from the mention rows | Known |
| Key or passing | How many of those videos are about it, and how many only mention it | The extraction's `role` | Known |
| First seen and last seen | The dates of the first and the newest video | The videos' publish dates | Known |
| Group | Its one home, or none | Filed by the model and corrected by a person | New |
| Maker | The company that makes it | Filed with the group. A company is not an entry, so this is where companies are kept. For frontier labs' models the site's `lab` already says it; for everything else it is new | New |
| Release of | For a model version, the line it belongs to; empty for everything else | Filed with the group | New |
| Filed by | Whether the model or a person set its group | Set when it is filed or corrected | New |
| Filed on | When its group was last set | Set when it is filed or corrected | New |

Ten of the fifteen fields are known to the site. Five are new, and no more are needed: the order inside a group and every count a page would show are worked out from the known fields, never stored.

## Order

Inside a group, tools are ranked by evidence from the videos, in this order:

1. **Channels** that name it, not counting sponsor reads. A thing five creators bring up outranks one creator saying it in five videos, which is the principle Trends already uses.
2. **Videos** that name it.
3. **Videos that are about it**, then the name, so that the order is always the same.

The landscape ranks over all time, because a landscape is not a news feed. The record keeps first seen and last seen, so a page can mark a tool as new or fading without changing the order, and Trends keeps the job of saying what is rising. A model line's evidence is that of the line and every version together, so that the newest release does not erase the history of the line it belongs to.

## Filing

The groups are a fixed, hand-written list that the model chooses from and never adds to, as it does with the site's tags in `src/analysis/tags.ts`. Left to invent its own, a model produces a vocabulary of near-synonyms, most used once, and the landscape stops being a structure. Each group in the list carries the fields above: its number, name, layer, job line, what belongs and what does not.

**Existing tools, once.** Every thing that passes the admission rule is filed in one pass, in batches, the way tags are. For each, the model is given the name, nicknames, kind, explanation, link, and up to three of the moments that are about it, together with the full group list; it answers with one group or "none", the maker, and, for a model, which line it is a version of if any. Lines are settled first, so that versions have something to attach to; where no entity bears a line's name (FLUX and Llama are held only as versions, and DeepSeek's own entity is the company), the filing step makes one, named as the maker names the family. Before the pass is accepted, a person checks the largest lines (the ones holding the most versions) and everything the model answered "none" for.

**A new tool, when its analysis finishes.** Filing is one more step at the end of an analysis, beside tagging and after identity has settled which names are the same thing (`src/analysis/identity.ts`), so that a merge is not filed twice. For every thing the analysis touched that now passes the admission rule and has no group, the model files it. A thing that is already filed is not asked again: it keeps its group, as a tool keeps the tags an earlier video gave it. A thing that does not yet pass the floor is simply not filed; it is filed by whichever later analysis lifts it over. If the call fails, the tool stays unfiled and is tried again at the next analysis; filing never holds an analysis up.

**Who can correct it.** An administrator, and no one else, on the same screens where hiding and nicknames are already managed (`/admin`, `/admin/names`). A correction sets the group, or sets "none", or sets the line a version belongs to. It records "filed by: person", and the model never overwrites a filing a person made.

**A tool that fits nowhere.** The model may answer "none". The tool is then **unplaced**: it has no group, it is not shown under any group, and it appears on an administrator's list. It is never pushed into the nearest group, because a wrong home distorts that group's order. The list of unplaced tools is the signal for adding a group (see Change). In the trial below, one tool of the first 150 is unplaced: AlphaFold, which does a job (predicting protein structure) that no group is hired for.

## Change

The structure will move as the videos do. Each change is made by hand in the group list, never by the model, and each says what happens to the tools.

**Add a group.** When five or more admitted, unplaced tools share a job that a visitor would state as a need in one sentence. The group is written into the list, and only the unplaced tools are filed again. Today two tools hint at one ("models for science": AlphaFold, AlphaGenome 2), which is below the bar, so no group is added.

**Split a group.** When a group holds more than 40 tools, or holds two jobs that a visitor would name differently. Both new groups are written; the old one is retired with a pointer to them; only the old group's tools are filed again, and the model chooses between the two successors, not among all groups. A tool that a person had filed there stays "filed by: person" and goes to the model's choice of successor, and is put on the review list. Languages and runtimes (3.1) is the group likeliest to need this first.

**Merge two groups.** When each holds fewer than five tools for a full quarter. All the tools move to the one that stays; the retired group's number redirects to it, so that no link breaks.

**Retire a group.** When no tool in it has been named in any video for 90 days, so its job has gone. Its tools are filed again among the remaining groups, and any the model cannot place become unplaced.

**Two tools are merged.** An administrator merges two names in `/admin/names`, and one entity becomes a nickname of the other. The surviving entity keeps its own group; but if the survivor was filed by the model and the other was filed by a person, the person's group wins, because a person's decision is the stronger evidence. Evidence is counted across the two once each (channels and videos are not added twice), and every "release of" pointer to the retired entity is moved to the survivor. Two real candidates are waiting today. "Ergo" and "Amazon Ergo" share one link and are one open-weight model: separately they stand at 2 and 3 channels, together at 5. And one analysis of a video (AI News, tbqs3ata) says Cursor was rebranded as Grok Build after SpaceX bought it: separately 14 and 5 channels, together 15. Both pairs share a group already, so a merge would change counts and ranks, not homes.

**A tool changes what it is.** There is no automatic switch. At the same interval at which enrichment refreshes an entity's link (`ENTITY_REFRESH_DAYS`, 30 days), a tool filed by the model is put to the model again, with its newest explanation and moments; if the answer is a different group it is not applied but put on the review list, and an administrator decides. A tool filed by a person is never put again, but an administrator can change it at any time. When the group changes, nothing else does: the tool keeps its evidence, and the old group simply stops listing it. The previous home is not kept on the record. OpenClaw shows why this matters: one analysis calls it "a software interface and client originally created to interact with Claude models", another "an open-source AI agent tool (originally named Claudebot)". It is filed as an always-on agent (2.2) and the review list is where a drift like that is caught.

A model version that a maker turns into a line of its own is handled by a person clearing its "release of", at which point it becomes an entry.

## The MCP's use

The structure exists so that a project can be described in words and answered in tools. The MCP does this, with no new data:

1. **Split the project into jobs.** The model reads the description and lists the separate needs: a coding agent, a database, somewhere to host it.
2. **Find each job's group.** Each job is matched against the group list's job lines and "belongs" text, and picks one group (two, if the job honestly spans them). A job that fits no group is reported as not covered, not stretched.
3. **Take the top of each group.** The tools come from the group in its order, never from the whole landscape. Constraints in the description (open-weight only, free, runs locally) filter by the explanation and move the job to a different group where needed: "runs locally" moves a model job from 1.1 to 1.2.
4. **Answer each job with one pick and at most two alternatives**, each with its evidence: channels, videos, the newest video that is about it with the moment, and its own link.
5. **Never recommend** a tool with no evidence floor, an unplaced tool, or a sponsor. When a group has little evidence (fewer than three channels), say so.

### Worked example

The description: *"A web app where our support team pastes a customer email and gets a drafted reply based on our help-centre articles. I will build it by directing a coding agent, in TypeScript and React. It needs somewhere to keep the articles, cheap hosting, a way to see errors in production, and I want model costs under control."*

| Job | Group | Pick | Alternatives |
|---|---|---|---|
| Have an agent write the code | 2.1 Coding agents | **Claude Code**: 25 channels, 141 videos. Newest video about it: "Docker made a VM?? (Docker Sandboxes)", NetworkChuck, 5 December (sillygoose.tv/a/mda8fjre, 0:00) | Codex (22 channels, 112 videos), Cursor (14 channels, 52 videos) |
| A model to draft the replies | 1.1 Hosted models | **Claude**: 30 channels, 256 videos. Newest: Philip Kiely, Baseten, "Inference Engineering for Coding Agents", AI Engineer, 6 December (sillygoose.tv/a/2pkvsckm, 4:33), using Claude Opus 5.5 as the expensive model routed to for harder tasks | GPT (26 channels, 156 videos), Gemini (23 channels, 113 videos) |
| Keep model costs under control | 1.2 Open-weight models, and 3.6 Model access and serving | **OpenRouter**: 13 channels, 21 videos. Newest: "Hackers Are Coming for Your AI Coding Agent", Cole Medin, 23 November (sillygoose.tv/a/8p358r7y, 10:03), where it sets weekly and permanent dollar limits on API keys. For a cheaper drafting model, **Qwen**, an open-weight line, 13 channels, 46 videos | Hugging Face (16 channels, 47 videos), Google AI Studio (6 channels, 11 videos) |
| The language | 3.1 Languages and runtimes | **TypeScript**: 6 channels, 18 videos. Newest: Matt Pocock on why type safety is critical, in NetworkChuck's "How to Actually Code with AI" (sillygoose.tv/a/ev7dbyjn, 2:17) | None needed: the description names it |
| The front end | 3.2 Frameworks and libraries | **React**: 8 channels, 14 videos. Newest: Theo, "I'm gonna miss coding" (sillygoose.tv/a/98szevyg, 5:34) | Next.js (4 channels, 5 videos) |
| Somewhere to keep the articles | 3.5 Databases and data platforms | **PostgreSQL**: 6 channels, 11 videos. Newest: Joe Zein, Soal Labs, "From Filesystems to Databases", AI Engineer, 3 December (sillygoose.tv/a/wvw5f6dg, 8:32), as the system of record | Supabase (4 channels, 5 videos) |
| Cheap hosting | 3.4 Clouds, containers and hosting | **Vercel**: 10 channels, 20 videos. Newest: Matt Pocock recommending it as simple, automated hosting for web apps, in the same NetworkChuck video (sillygoose.tv/a/ev7dbyjn, 1:15:40) | Railway (4 channels, 5 videos) |
| See errors in production | 3.7 Monitoring and analytics | **Sentry**: 5 channels, 10 videos. Newest: Yacine Mahdid, "Agent Shapes", AI Engineer, 5 December (sillygoose.tv/a/6yntyeyd, 39:10), using it to capture and analyse an agent's execution traces | PostHog (4 channels, 6 videos) |

The short list the MCP would return: Claude Code, Claude, OpenRouter (with Qwen as the cost-saver), TypeScript, React, PostgreSQL, Vercel and Sentry. The counts are as of 6 December. The answer gives TypeScript no alternative because the description names it, and it leaves out YouTube, Slack and Anthropic however often they came up, because they are not entries.

## Proof: a trial filing

This is a test of the structure against the real corpus. The 150 tools seen in the most channels in production on 6 December 2026 were filed, each into exactly one group, using the framework above and nothing else. "Seen in the most channels" means the number of different channels that name the thing, sponsor reads and asides not counted, with a model line counted across all its versions and the site's own merges applied; ties go to the tool with more videos, then more videos about it, then the name. The walk stopped when 150 had been admitted; the last is Ubuntu (3 channels, 5 videos). The site's own merges were applied and no others: Ergo and Amazon Ergo, and Cursor and Grok Build, are separate rows because they are separate on the site today.

The filing was done by reading each tool's name, explanation and moments, which is the job the model will do in the next card. It has not been reviewed by a person, and a reviewer should expect to move some rows. What the trial tests is the structure.

**Results.** All 150 are placed except one. No group holds more than 12 and none is empty, against limits of 8 unplaced, 25 in a group, and no empty group. The one unplaced tool is AlphaFold.

| Group | Tools in the trial |
|---|---|
| 1.1 Hosted models | 6 |
| 1.2 Open-weight models | 8 |
| 1.3 Image and video generation models | 8 |
| 1.4 Voice and music models | 4 |
| 2.1 Coding agents | 9 |
| 2.2 Always-on personal agents | 6 |
| 2.3 Chat assistants | 5 |
| 2.4 App and site builders | 3 |
| 2.5 Agent building blocks | 2 |
| 3.1 Languages and runtimes | 12 |
| 3.2 Frameworks and libraries | 6 |
| 3.3 Editors, source control and code review | 8 |
| 3.4 Clouds, containers and hosting | 11 |
| 3.5 Databases and data platforms | 4 |
| 3.6 Model access and serving | 5 |
| 3.7 Monitoring and analytics | 2 |
| 3.8 Chips and computers | 8 |
| 3.9 Robots | 3 |
| 4.1 Video, audio and motion | 7 |
| 4.2 Image, design and 3D | 7 |
| 4.3 Documents, charts and canvases | 3 |
| 4.4 Sales, support, finance and HR | 9 |
| 4.5 Projects, meetings and automation | 3 |
| 5.1 Coding and agent benchmarks | 3 |
| 5.2 Leaderboards and indexes | 2 |
| 5.3 Reasoning and knowledge-work exams | 5 |

**A held-out check.** The next 100 entries after the 150 (ranks 151 to 250, down to two channels) were filed the same way, without changing a group. Two did not fit: AlphaGenome 2, Home Assistant. The other 98 went to existing groups, so the 26 groups were not fitted only to the first 150.

**The filing.** In rank order. A model line shows how many names it stands for on the site.

| # | Tool | Channels | Videos | Group |
|---|---|---|---|---|
| 1 | Claude (39 names) | 30 | 256 | 1.1 Hosted models |
| 2 | GPT (35 names) | 26 | 156 | 1.1 Hosted models |
| 3 | Claude Code | 25 | 141 | 2.1 Coding agents |
| 4 | Gemini (27 names) | 23 | 113 | 1.1 Hosted models |
| 5 | ChatGPT | 23 | 111 | 2.3 Chat assistants |
| 6 | Codex | 22 | 112 | 2.1 Coding agents |
| 7 | GitHub | 19 | 87 | 3.3 Editors, source control and code review |
| 8 | Meta Muse (2 names) | 19 | 52 | 2.3 Chat assistants |
| 9 | OpenClaw | 19 | 30 | 2.2 Always-on personal agents |
| 10 | MCP | 17 | 63 | 2.5 Agent building blocks |
| 11 | Grok Bot | 16 | 49 | 2.2 Always-on personal agents |
| 12 | Hugging Face | 16 | 47 | 3.6 Model access and serving |
| 13 | Blender | 16 | 38 | 4.2 Image, design and 3D |
| 14 | Dots | 16 | 35 | 2.2 Always-on personal agents |
| 15 | Artificial Analysis | 15 | 46 | 5.2 Leaderboards and indexes |
| 16 | Python | 15 | 43 | 3.1 Languages and runtimes |
| 17 | Antigravity | 15 | 35 | 2.1 Coding agents |
| 18 | Grok (2 names) | 15 | 27 | 1.1 Hosted models |
| 19 | Cursor | 14 | 52 | 2.1 Coding agents |
| 20 | Qwen (32 names) | 13 | 46 | 1.2 Open-weight models |
| 21 | Kimi (3 names) | 13 | 33 | 1.2 Open-weight models |
| 22 | OpenRouter | 13 | 21 | 3.6 Model access and serving |
| 23 | GPT Image (7 names) | 13 | 17 | 1.3 Image and video generation models |
| 24 | Claude Duet | 12 | 23 | 2.2 Always-on personal agents |
| 25 | Hermes | 12 | 19 | 2.2 Always-on personal agents |
| 26 | Adobe Premiere | 12 | 19 | 4.1 Video, audio and motion |
| 27 | DeepSeek (14 names) | 11 | 28 | 1.2 Open-weight models |
| 28 | Artifacts | 11 | 22 | 2.4 App and site builders |
| 29 | Amazon Web Services | 11 | 17 | 3.4 Clouds, containers and hosting |
| 30 | Terminal-Bench | 10 | 25 | 5.1 Coding and agent benchmarks |
| 31 | GLM (6 names) | 10 | 22 | 1.2 Open-weight models |
| 32 | Vercel | 10 | 20 | 3.4 Clouds, containers and hosting |
| 33 | Three.js | 10 | 17 | 3.2 Frameworks and libraries |
| 34 | Claude Desktop | 10 | 16 | 2.3 Chat assistants |
| 35 | Adobe Photoshop | 10 | 15 | 4.2 Image, design and 3D |
| 36 | Rust | 9 | 31 | 3.1 Languages and runtimes |
| 37 | Linux | 9 | 24 | 3.4 Clouds, containers and hosting |
| 38 | Salesforce | 9 | 24 | 4.4 Sales, support, finance and HR |
| 39 | Lean | 9 | 23 | 3.1 Languages and runtimes |
| 40 | FrontierCode | 9 | 17 | 5.1 Coding and agent benchmarks |
| 41 | Google Cloud | 9 | 16 | 3.4 Clouds, containers and hosting |
| 42 | Git | 8 | 32 | 3.3 Editors, source control and code review |
| 43 | Linear | 8 | 18 | 4.5 Projects, meetings and automation |
| 44 | Jev | 8 | 17 | 1.1 Hosted models |
| 45 | Unreal Engine | 8 | 14 | 4.2 Image, design and 3D |
| 46 | React | 8 | 14 | 3.2 Frameworks and libraries |
| 47 | Docker | 8 | 13 | 3.4 Clouds, containers and hosting |
| 48 | Figma | 7 | 20 | 4.2 Image, design and 3D |
| 49 | T3 Code | 7 | 19 | 2.1 Coding agents |
| 50 | Ramp | 7 | 18 | 4.4 Sales, support, finance and HR |
| 51 | GitHub Copilot | 7 | 14 | 2.1 Coding agents |
| 52 | npm | 7 | 14 | 3.3 Editors, source control and code review |
| 53 | Nano Banana (4 names) | 7 | 12 | 1.3 Image and video generation models |
| 54 | TPU | 7 | 11 | 3.8 Chips and computers |
| 55 | Blackwell | 7 | 9 | 3.8 Chips and computers |
| 56 | TypeScript | 6 | 18 | 3.1 Languages and runtimes |
| 57 | Gemma (8 names) | 6 | 16 | 1.2 Open-weight models |
| 58 | JavaScript | 6 | 16 | 3.1 Languages and runtimes |
| 59 | Gemini app | 6 | 12 | 2.3 Chat assistants |
| 60 | Google AI Studio | 6 | 11 | 3.6 Model access and serving |
| 61 | PostgreSQL | 6 | 11 | 3.5 Databases and data platforms |
| 62 | OpenCode | 6 | 10 | 2.1 Coding agents |
| 63 | FLUX (9 names) | 6 | 9 | 1.3 Image and video generation models |
| 64 | ElevenLabs | 6 | 9 | 1.4 Voice and music models |
| 65 | Descript | 6 | 9 | 4.1 Video, audio and motion |
| 66 | Llama (8 names) | 6 | 9 | 1.2 Open-weight models |
| 67 | Claude Design | 6 | 8 | 4.2 Image, design and 3D |
| 68 | Lovable | 6 | 8 | 2.4 App and site builders |
| 69 | HubSpot | 6 | 8 | 4.4 Sales, support, finance and HR |
| 70 | Higgsfield | 6 | 7 | 1.3 Image and video generation models |
| 71 | ARC-AGI | 6 | 7 | 5.3 Reasoning and knowledge-work exams |
| 72 | Plaid | 6 | 6 | 4.4 Sales, support, finance and HR |
| 73 | Mac Studio | 6 | 6 | 3.8 Chips and computers |
| 74 | Suno | 6 | 6 | 1.4 Voice and music models |
| 75 | Jira | 5 | 13 | 4.5 Projects, meetings and automation |
| 76 | Sentry | 5 | 10 | 3.7 Monitoring and analytics |
| 77 | SWE-bench | 5 | 10 | 5.1 Coding and agent benchmarks |
| 78 | Claude Cowork | 5 | 9 | 2.2 Always-on personal agents |
| 79 | Devin | 5 | 9 | 2.1 Coding agents |
| 80 | MiniMax (2 names) | 5 | 9 | 1.3 Image and video generation models |
| 81 | Granola | 5 | 9 | 4.5 Projects, meetings and automation |
| 82 | ChatGPT Work | 5 | 8 | 2.3 Chat assistants |
| 83 | Epoch Capabilities Index | 5 | 8 | 5.2 Leaderboards and indexes |
| 84 | Shopify | 5 | 8 | 4.4 Sales, support, finance and HR |
| 85 | Grok Build | 5 | 7 | 2.1 Coding agents |
| 86 | Kling (4 names) | 5 | 7 | 1.3 Image and video generation models |
| 87 | PHP | 5 | 7 | 3.1 Languages and runtimes |
| 88 | Snowflake | 5 | 7 | 3.5 Databases and data platforms |
| 89 | DaVinci Resolve | 5 | 6 | 4.1 Video, audio and motion |
| 90 | FFmpeg | 5 | 6 | 4.1 Video, audio and motion |
| 91 | Raspberry Pi | 5 | 6 | 3.8 Chips and computers |
| 92 | Wispr Flow | 5 | 6 | 1.4 Voice and music models |
| 93 | Claude Sheets | 5 | 5 | 4.3 Documents, charts and canvases |
| 94 | Databricks | 5 | 5 | 3.5 Databases and data platforms |
| 95 | Remotion | 5 | 5 | 4.1 Video, audio and motion |
| 96 | Remote Labor Index | 5 | 5 | 5.3 Reasoning and knowledge-work exams |
| 97 | Stable Diffusion | 5 | 5 | 1.3 Image and video generation models |
| 98 | Vera Rubin GPU | 5 | 5 | 3.8 Chips and computers |
| 99 | Adobe After Effects | 5 | 5 | 4.1 Video, audio and motion |
| 100 | GDPval | 5 | 5 | 5.3 Reasoning and knowledge-work exams |
| 101 | Nemotron (9 names) | 4 | 9 | 1.2 Open-weight models |
| 102 | Bun | 4 | 9 | 3.1 Languages and runtimes |
| 103 | AlphaFold | 4 | 9 | Unplaced |
| 104 | Node.js | 4 | 9 | 3.1 Languages and runtimes |
| 105 | o1 (3 names) | 4 | 9 | 1.1 Hosted models |
| 106 | Inkling (4 names) | 4 | 8 | 1.2 Open-weight models |
| 107 | Harvey | 4 | 8 | 4.4 Sales, support, finance and HR |
| 108 | Java | 4 | 7 | 3.1 Languages and runtimes |
| 109 | cURL | 4 | 7 | 3.3 Editors, source control and code review |
| 110 | Seedance (2 names) | 4 | 6 | 1.3 Image and video generation models |
| 111 | PostHog | 4 | 6 | 3.7 Monitoring and analytics |
| 112 | Replit | 4 | 6 | 2.4 App and site builders |
| 113 | Visual Studio Code | 4 | 6 | 3.3 Editors, source control and code review |
| 114 | GitHub Actions | 4 | 5 | 3.3 Editors, source control and code review |
| 115 | Optimus | 4 | 5 | 3.9 Robots |
| 116 | PyTorch | 4 | 5 | 3.2 Frameworks and libraries |
| 117 | Apollo | 4 | 5 | 3.9 Robots |
| 118 | Canva | 4 | 5 | 4.2 Image, design and 3D |
| 119 | Fireworks AI | 4 | 5 | 3.6 Model access and serving |
| 120 | GB300 | 4 | 5 | 3.8 Chips and computers |
| 121 | Gong | 4 | 5 | 4.4 Sales, support, finance and HR |
| 122 | Microsoft Azure | 4 | 5 | 3.4 Clouds, containers and hosting |
| 123 | Next.js | 4 | 5 | 3.2 Frameworks and libraries |
| 124 | RTX 5090 | 4 | 5 | 3.8 Chips and computers |
| 125 | Railway | 4 | 5 | 3.4 Clouds, containers and hosting |
| 126 | Supabase | 4 | 5 | 3.5 Databases and data platforms |
| 127 | Tailscale | 4 | 5 | 3.4 Clouds, containers and hosting |
| 128 | Tailwind CSS | 4 | 5 | 3.2 Frameworks and libraries |
| 129 | Unity | 4 | 5 | 4.2 Image, design and 3D |
| 130 | Claude Data | 4 | 4 | 4.3 Documents, charts and canvases |
| 131 | Claude Whiteboards | 4 | 4 | 4.3 Documents, charts and canvases |
| 132 | CUDA | 4 | 4 | 3.2 Frameworks and libraries |
| 133 | Clay | 4 | 4 | 4.4 Sales, support, finance and HR |
| 134 | DGX Spark | 4 | 4 | 3.8 Chips and computers |
| 135 | GitLab | 4 | 4 | 3.3 Editors, source control and code review |
| 136 | Whisper | 4 | 4 | 1.4 Voice and music models |
| 137 | ATLAS | 4 | 4 | 3.9 Robots |
| 138 | Agents' Last Exam | 4 | 4 | 5.3 Reasoning and knowledge-work exams |
| 139 | Amazon Bedrock | 4 | 4 | 3.6 Model access and serving |
| 140 | Humanity's Last Exam | 4 | 4 | 5.3 Reasoning and knowledge-work exams |
| 141 | Loom | 4 | 4 | 4.1 Video, audio and motion |
| 142 | Mercor | 4 | 4 | 4.4 Sales, support, finance and HR |
| 143 | Terraform | 4 | 4 | 3.4 Clouds, containers and hosting |
| 144 | WebAssembly | 4 | 4 | 3.1 Languages and runtimes |
| 145 | Kubernetes | 3 | 8 | 3.4 Clouds, containers and hosting |
| 146 | Go | 3 | 7 | 3.1 Languages and runtimes |
| 147 | Pi | 3 | 6 | 2.5 Agent building blocks |
| 148 | Bash | 3 | 6 | 3.1 Languages and runtimes |
| 149 | Warp | 3 | 5 | 3.3 Editors, source control and code review |
| 150 | Ubuntu | 3 | 5 | 3.4 Clouds, containers and hosting |

## What this does not settle

The layers and groups are a first reading of the corpus on one day, and the group list is meant to be revised as above. The trial was filed by one reading and not by the next card's model, so its placements are a test, not a record. The three groups with only two tools in the trial (2.5 Agent building blocks, 3.7 Monitoring and analytics, 5.2 Leaderboards and indexes) are real jobs that the videos name often enough below the first 150 to fill them, but they are the first candidates for merging if the corpus does not grow into them.
