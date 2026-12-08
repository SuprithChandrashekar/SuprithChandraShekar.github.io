/* Every word on the site lives in this file. Edit here, nothing else needs to change.
   The 3D cards, the INFO sheet, the showcase captions and the finale letters are all drawn
   from it. */

export const SITE = {
  identity: {
    name: "Suprith Chandra Shekar",
    code: "SCS",
    role: "Quality engineer",
    status: "Quality engineering intern on Tesla Megapack. M.S. Industrial Engineering at UIUC, May 2027. Open to full-time quality engineering roles from June 2027.",
    links: [
      { label: "LinkedIn", href: "https://www.linkedin.com/in/suprith-c-shekar" },
      { label: "GitHub", href: "https://github.com/SuprithChandrashekar" },
      { label: "VoltBroker", href: "https://voltbroker.vercel.app" }
    ]
  },

  /* The code at the finish. A phone that scans it opens `href`. `mark` is the three letters
     in its middle. Press Q in showcase mode to show it full screen. */
  connect: { label: "Connect on LinkedIn", href: "https://www.linkedin.com/in/suprith-c-shekar", mark: "SCS" },

  hero: {
    titleLines: ["IT", "STARTED", "WITH", "BRAKES."],
    tagline: "I take the part that isn't allowed to fail.",
    byline: "Suprith Chandra Shekar. Quality engineering intern, Tesla Megapack. Deloitte before that.",
    cue: "Scroll to run"
  },

  /* Sound. The page is silent until a visitor presses SOUND. Each level runs from 0 to 1.5,
     and 0 turns that layer off. Open the page with ?mix on the address to hear each sound
     and set these by ear. */
  sound: { volume: 0.8, effects: 1, engine: 1, music: 1 },

  /* A second look: red page, silver trim. It is worn in showcase mode (?showcase), and on a
     link that ends in ?for=austin. Nobody else is offered it.
     bg is the page colour, trim replaces the new mech's gold, and electric gives the runner
     the whine of a motor in place of its engine hum. */
  theme: { key: "austin", label: "Austin", bg: "#b3141d", trim: "#dfe3e8", electric: true },

  /* The runner. "classic" is the first mech and "apex" the black and gold one. Whichever
     is named here is the one visitors meet, and NEW MECH in the bottom bar switches between
     the two. To run your own model, put its file in assets/models/ and give the path here.
     Open the page with ?fit on the address to adjust these in the browser and copy the
     result. The README has the details. */
  runner: {
    model: "classic",
    yaw: 180,        // degrees to turn the model so it faces down the runway
    tilt: 0,         // degrees to tip it upright, for files that arrive lying down
    height: 3.2,     // how tall it stands, in world units. The mech is 3.2
    lift: 0,         // raise or lower it against the floor
    clip: null,      // name of the run animation. null picks one by its name
    idle: null,      // name of the standing animation for the start blocks. false for none
    speed: 1,        // playback rate of the run animation
    inPlace: true,   // cancel forward travel baked into the animation
    stride: true,    // if a humanoid has no animation, run it from its skeleton. false makes it glide
    credit: ""       // shown at the foot of INFO, for models whose licence asks for a credit
  },

  /* The short version, shown at the top of INFO. */
  about: [
    "I'm a quality engineering intern on Megapack at Tesla's Megafactory in Texas, and I finish an M.S. in Industrial Engineering at UIUC in May 2027.",
    "Every job I've had was the same job in a different building. On a 60-member race team I owned the brakes and the quality gate. At Deloitte I wrote the phase gates for a 200-person ServiceNow programme, then owned release governance across 30+ system interfaces. My thesis is the verification plan for a mixed-reality simulator where clinicians can get a procedure wrong safely. At Tesla I run containments, gage and capability studies, and build the dashboards my team works from.",
    "I go where failure is expensive and build the system that catches it. I'm looking for a full-time quality engineering role from June 2027."
  ],

  /* What I did at one stop on the route, in the shape a recruiter asks for: what I did and
     what came of it. `at` is the stop, counted from 0. Showcase mode gives each item its own
     key press at that stop, and INFO lists them under the short version.
     This file is public. Keep anything an employer would call confidential out of it:
     product faults, unit counts, internal tool names. Specifics for showing in person go
     in js/content.local.js, which never leaves your machine. See the end of this file. */
  proof: {
    at: 4,
    org: "At Tesla",
    items: [
      {
        title: "Containment and 8D",
        did: "Led a line-side quality containment and the 8D behind it. Scoped it from build genealogy data, posted the quality alert, wrote the root cause and countermeasures, and updated the PFMEA and control plan.",
        result: "Units cleared inside a week, with countermeasures in place."
      },
      {
        title: "Gage and capability studies",
        did: "Qualified an electrical safety tester with a Minitab gage study, ran per-bolt torque capability studies on five fastening joints, and designed a materials lab test for a part failure.",
        result: "The line's fastening acceptance tasks closed on those studies."
      },
      {
        title: "The team's working view",
        did: "Built the dashboard that shows where every validation ticket stands by station, owner and date, and kept it current.",
        result: "Linked from the daily stand-up and used to set closure dates."
      }
    ]
  },

  /* Six sectors along the runway. `at` is the scroll position each nav button jumps to. */
  sectors: [
    { id: "start",   label: "Start",   at: 0.0,   from: 0.0,   caption: "" },
    { id: "builds",  label: "Builds",  at: 0.112, from: 0.09,  caption: "On a race team I owned the brakes. The habit stuck. Six builds, brakes first." },
    { id: "numbers", label: "Numbers", at: 0.372, from: 0.36,  caption: "Six numbers. Each one comes with its context." },
    { id: "method",  label: "Method",  at: 0.598, from: 0.585, caption: "Four dials, set where I work." },
    { id: "route",   label: "Route",   at: 0.778, from: 0.765, caption: "Race bay to Megafactory, with the thread that carried over at each stop." },
    { id: "finish",  label: "Finish",  at: 1.0,   from: 0.945, caption: "" }
  ],

  builds: [
    {
      slug: "helios",
      kicker: "Hardware programme, 4 years",
      title: "Team Helios Racing",
      tagline: "Lead engineer and quality lead. National champions, 2020.",
      blurb: "I owned the braking subsystem for a 60-member student team, from design through validation, and ran the DFMEA quality gates. The hardware ran 4+ hours of continuous endurance validation. We won Enduro Student India in 2020.",
      meta: [["Role", "Lead, quality"], ["Team", "60 members"], ["Result", "National champion"]],
      stack: ["SolidWorks", "CATIA", "NX", "ANSYS", "DFMEA", "DFM/DFA", "GD&T"],
      links: [{ label: "Case study", href: "projects/helios.html" }]
    },
    {
      slug: "superalloy",
      kicker: "Materials research",
      title: "Superalloy Microstructure",
      tagline: "Stress-transfer pathways in nickel superalloys.",
      blurb: "I modelled SEM microstructures as weighted graphs with grain boundaries as edges, then ran min-cut and community detection to find the load paths most likely to fail.",
      meta: [["Approach", "Graph theory"], ["Subject", "Ni superalloy"], ["Output", "Failure paths"]],
      stack: ["Python", "NetworkX", "SEM image analysis", "Graph theory"],
      links: [{ label: "Case study", href: "projects/superalloy.html" }]
    },
    {
      slug: "quality",
      kicker: "Manufacturing quality",
      title: "Ultrasonic Welding Analytics",
      tagline: "Defect detection on welding sensor streams.",
      blurb: "SPC charts and capability studies on continuous sensor data, with a supervised classifier that flags defect signatures as they happen. DOE and measurement-system analysis in Minitab.",
      meta: [["Domain", "Manufacturing"], ["Methods", "SPC, MSA, ML"], ["Tools", "Python, Minitab"]],
      stack: ["Python", "scikit-learn", "Minitab", "pandas", "SPC"],
      links: [{ label: "Case study", href: "projects/quality.html" }]
    },
    {
      slug: "voltbroker",
      kicker: "Product design, energy hardware",
      title: "VoltBroker",
      tagline: "A B2B transformer marketplace, designed and built solo.",
      blurb: "Utility-grade transformers are still bought over phone calls and PDF datasheets. VoltBroker gives procurement teams verified brokers, an RFQ flow and logistics in one place. 15+ pages across 8 transformer categories.",
      meta: [["Role", "Solo design + build"], ["Stack", "Next.js, TS"], ["Status", "Live preview"]],
      stack: ["Next.js", "React", "TypeScript", "Vercel", "Claude Code", "Claude Design"],
      links: [
        { label: "Case study", href: "projects/voltbroker.html" },
        { label: "Live site", href: "https://voltbroker.vercel.app" }
      ]
    },
    {
      slug: "simulator",
      kicker: "M.S. thesis, verification and validation",
      title: "Procedure Simulator V&V",
      tagline: "The test plan for a simulator where clinicians can fail safely.",
      blurb: "I designed the verification and validation framework for a mixed-reality neonatal procedure simulator with DFSS and DMADV: project charter, CTQ tree, and an FMEA risk register that ranks seven failure modes by RPN. I chose the evaluation instruments and drafted the study protocol.",
      meta: [["Role", "V&V lead"], ["Lab", "HXRI, UIUC"], ["Method", "DFSS, FMEA"]],
      stack: ["DFSS / DMADV", "FMEA", "CTQ tree", "Meta Quest 3", "SUS, Sim-TLX, SSQ"],
      links: []
    },
    {
      slug: "work-kanban",
      kicker: "Open-source tool, AI in the loop",
      title: "Work Kanban",
      tagline: "A task board that hands cards to AI agents and tracks each one until it closes.",
      blurb: "I plan the work as cards, AI agents pick them up, and every card comes back to me for review before it closes. I set the work, check it and own the call. In its first eight days it routed 144 requests and closed 23 cards.",
      meta: [["Role", "Solo design + build"], ["Licence", "MIT, open source"], ["Status", "Version 2.3"]],
      stack: ["JavaScript", "HTML", "AI agents", "Prompt design"],
      links: [{ label: "GitHub", href: "https://github.com/SuprithChandrashekar/work-kanban" }]
    }
  ],

  numbers: [
    { value: "3.91", unit: "/4.0", source: "UIUC",        label: "GPA, M.S. Industrial Engineering" },
    { value: "200",  unit: "",     source: "Deloitte",    label: "people on the ServiceNow programme I wrote phase gates for" },
    { value: "30+",  unit: "",     source: "Deloitte",    label: "system interfaces under my release governance" },
    { value: "2.5",  unit: "yrs",  source: "Deloitte",    label: "in consulting, promoted ahead of cycle" },
    { value: "60",   unit: "",     source: "Team Helios", label: "member race team. National champions in 2020" },
    { value: "A+",   unit: "",     source: "UIUC",        label: "in OR Models for Manufacturing Systems. A in Design for Six Sigma" }
  ],

  /* Each dial runs between two poles. `set` is where the pointer stops, 0 to 1. */
  method: [
    {
      title: "Evidence first",
      poles: ["Opinion", "Data"],
      set: 0.93,
      body: "A gage study before I trust a tester. A capability study before I sign off a joint."
    },
    {
      title: "Systems thinking",
      poles: ["Happy path", "Failure modes"],
      set: 0.86,
      body: "A line is a system with dependencies, constraints and failure modes. I design for the failure modes first."
    },
    {
      title: "AI, with me in control",
      poles: ["By hand", "With agents"],
      set: 0.8,
      body: "Agents do the legwork on my task board. I set the work, review it and own the call."
    },
    {
      title: "Operational honesty",
      poles: ["Impressive", "True"],
      set: 0.97,
      body: "A metric gets its context or it stays out. Every number here says where it came from."
    }
  ],

  /* Oldest first, because the story starts with brakes. */
  route: [
    {
      period: "2018 to 2022",
      org: "R.V. College of Engineering",
      role: "B.E. Mechanical Engineering. Team Helios Racing, lead engineer and quality lead",
      body: "Owned the braking subsystem on a 60-member race team. National champions at Enduro Student India 2020. Interned at Larsen & Toubro Defense in 2020.",
      thread: "Nothing leaves the bay without an inspection gate."
    },
    {
      period: "2022 to 2024",
      org: "Deloitte",
      role: "Consulting Analyst, Customer Strategy and Applied Design. Bengaluru",
      body: "Phase-gate roadmaps and milestone governance for a 200-person ServiceNow ITSM/ITOM programme at a German enterprise. Pre-sales, RFP responses and executive presentations.",
      thread: "A 200-person plan is a sequence of gates with owners."
    },
    {
      period: "2024",
      org: "Deloitte",
      role: "Consultant, Enterprise Technology & Performance. Promoted ahead of cycle",
      body: "Execution governance for multi-site deployments across 30+ system interfaces. Wrote the SOPs and led defect resolution for a 10-person team.",
      thread: "Every release is a quality event."
    },
    {
      period: "2025 to 2027",
      org: "University of Illinois",
      role: "M.S. Industrial Engineering, Urbana-Champaign. Graduate teaching assistant",
      body: "Design for Six Sigma, applied statistics, manufacturing quality and operations research. Thesis at the HXRI Lab: verification and validation of a mixed-reality simulator for neonatal procedure training.",
      thread: "The statistics under the gates. SPC, DOE and measurement-system analysis."
    },
    {
      period: "Aug 2026 to now",
      org: "Tesla",
      role: "Quality engineering intern, Megapack",
      body: "Megafactory Texas in Brookshire, on the battery quality team while new lines come into production. Containment and 8D, gage and capability studies, and the dashboard the team works from.",
      thread: "The same gates, on a product that sits on the grid."
    }
  ],

  credentials: [
    "ServiceNow Certified System Administrator",
    "Kore.ai Certified Advanced Developer",
    "Published in IJCSNS, Vol. 24, 2024",
    "Promoted early at Deloitte, Consulting Analyst to Consultant",
    "National champion, Enduro Student India 2020"
  ],

  finale: {
    /* Converges out of the dust at the end of the runway. Wide and tall layouts. */
    linesWide: ["I SPEAK BOARDROOM", "AND FACTORY FLOOR."],
    linesTall: ["I SPEAK", "BOARDROOM", "AND FACTORY", "FLOOR."],
    sub: "At Deloitte I sat where the plan gets approved. At Tesla I stand where it gets built."
  }
};

/* Private additions for showing the page in person.

   When the page is opened in showcase mode from your own machine (localhost), a file named
   js/content.local.js is read if it is there, and whatever it holds is laid over the
   content above. Use it for the specifics you would say out loud to the person beside you
   but would not publish. The file is listed in .gitignore, so git will not pick it up, and
   the published site never asks for it.

   It looks like this, with any of the blocks above:
     export const LOCAL = { proof: { items: [ ... ] }, numbers: [ ... ] };
   A list replaces the list above whole. Anything else is merged in. */
const local = typeof location !== "undefined"
  && ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)
  && new URLSearchParams(location.search).has("showcase");
if (local) {
  const lay = (base, over) => {
    for (const [key, value] of Object.entries(over || {})) {
      const both = value && typeof value === "object" && !Array.isArray(value) && base[key] && typeof base[key] === "object" && !Array.isArray(base[key]);
      if (both) lay(base[key], value);
      else base[key] = value;
    }
  };
  try {
    const extra = await import("./content.local.js");
    lay(SITE, extra.LOCAL);
    SITE.private = true;
  } catch (e) { /* no private file here, which is the usual case */ }
}
