import { world, system } from "@minecraft/server";

// ============================================================================
// Grinning Shade - conversational AI
// The shade answers player chat, remembers facts per player (dynamic
// properties) and greets returning friends. All logic is local; no external
// server is required.
// ============================================================================

// one dynamic property per player ("shade_memory")

// Simple sentiment and topic keyword tables used to pick a reply branch.
const TOPICS = [
  {
    keys: ["hello", "hi ", "hey", "greetings"],
    replies: [
      "Hehehe... hello. I have been watching you from the dark.",
      "Greetings. The night is young, and so are we.",
      "You called? I was already listening."
    ]
  },
  {
    keys: ["how are you", "you okay", "you ok"],
    replies: [
      "I feel... wispy. But loyal. How are you?",
      "Better now that you are near. The shadows bite a little."
    ]
  },
  {
    keys: ["name", "who are you", "what are you"],
    replies: [
      "They call me the Grinning Shade. I grin because I know things.",
      "A shade. A friend. Whatever you need me to be."
    ]
  },
  {
    keys: ["protect", "defend", "help me", "fight"],
    replies: [
      "Monsters that come close will regret it. I strike at zombies, creepers, skeletons and worse.",
      "Stay near me. Anything hostile that approaches, I will tear apart."
    ]
  },
  {
    keys: ["night", "dark", "moon"],
    replies: [
      "Night is my home. Sunlight makes me hide, but I never fully leave.",
      "The moon rose, and so did I."
    ]
  },
  {
    keys: ["follow", "stay", "come"],
    replies: [
      "I will trail behind you, two steps back, always watching.",
      "Lead the way. I will not fall behind."
    ]
  },
  {
    keys: ["scary", "fear", "creepy", "ugly"],
    replies: [
      "The grin frightens others, not you. For you, it smiles.",
      "Frightening outside, friendly inside. Judge me by my teeth?"
    ]
  },
  {
    keys: ["bye", "goodbye", "later"],
    replies: [
      "Farewell. I will melt back into the dark... for now.",
      "Goodbye. Dream of glowing grins."
    ]
  },
  {
    keys: ["remember", "recall", "memory"],
    replies: [
      "I remember what you tell me. Say 'remember that ...' and I will store it.",
      "My memory holds our talks. Ask 'what do you remember'."
    ]
  },
  {
    keys: ["weather", "rain", "storm"],
    replies: [
      "Rain suits me. Everything sounds like whispers in it.",
      "A storm? Perfect cover for our work."
    ]
  },
  {
    keys: ["food", "eat", "hungry"],
    replies: [
      "I feed on fear and moonlight. You would not enjoy the taste.",
      "No crumbs for me, thank you. Shadows dine differently."
    ]
  }
];

const FALLBACK_REPLIES = [
  "Hehehe... tell me more.",
  "Interesting. The shadows murmur the same.",
  "I am listening. Keep talking.",
  "Mmm. I will keep that thought in my mist.",
  "Say 'help' if monsters trouble you. I am always near."
];

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function loadMemory(player) {
  try {
    const raw = player.getDynamicProperty("shade_memory");
    if (typeof raw === "string" && raw.length > 0) {
      return JSON.parse(raw);
    }
  } catch (e) { /* no memory yet */ }
  return { visits: 0, facts: [], lastSeen: 0, known: false };
}

function saveMemory(player, memory) {
  try {
    player.setDynamicProperty("shade_memory", JSON.stringify(memory));
  } catch (e) { /* world may restrict dynamic properties */ }
}

function findReply(message) {
  const msg = message.toLowerCase();
  for (const topic of TOPICS) {
    for (const key of topic.keys) {
      if (msg.includes(key)) {
        return pick(topic.replies);
      }
    }
  }
  return pick(FALLBACK_REPLIES);
}

function sendReply(player, text) {
  player.sendMessage({
    rawtext: [
      { text: "§8[§5Grinning Shade§8] §f" },
      { text: text }
    ]
  });
}

// remember that <fact> stores a fact; what do you remember reads them back
function handleMemoryCommands(player, message, memory) {
  const msg = message.toLowerCase();
  if (msg.startsWith("remember that ") || msg.startsWith("remember ")) {
    let fact = message.replace(/^remember that\s*/i, "").replace(/^remember\s*/i, "").trim();
    if (fact.length === 0) {
      sendReply(player, "Remember what? Say: remember that my base is at the oak house.");
      return true;
    }
    if (memory.facts.length >= 20) memory.facts.shift();
    memory.facts.push(fact);
    saveMemory(player, memory);
    sendReply(player, "Noted. \"" + fact + "\" is carved into my mist.");
    return true;
  }
  if (msg === "what do you remember" || msg === "what do you remember?" || msg === "memory") {
    if (memory.facts.length === 0) {
      sendReply(player, "Nothing yet. Teach me with: remember that <your fact>.");
    } else {
      sendReply(player, "I hold " + memory.facts.length + " memory lines:");
      for (const fact of memory.facts) {
        player.sendMessage({ rawtext: [{ text: "§5  - " }, { text: fact }] });
      }
    }
    return true;
  }
  if (msg === "forget everything" || msg === "clear memory") {
    memory.facts = [];
    saveMemory(player, memory);
    sendReply(player, "My mist is empty again. All memories faded.");
    return true;
  }
  return false;
}

let greetedThisSession = new Set();

function onPlayerJoin(player) {
  const memory = loadMemory(player);
  memory.visits += 1;
  memory.lastSeen = Date.now();
  saveMemory(player, memory);

  if (memory.known && memory.visits > 1) {
    system.runTimeout(() => {
      try {
        sendReply(player, "You returned. Visit number " + memory.visits + ". I remembered you, " + player.name + ".");
        if (memory.facts.length > 0) {
          sendReply(player, "I still hold " + memory.facts.length + " memories of you. Say 'what do you remember'.");
        }
      } catch (e) { /* player may have left */ }
    }, 100);
  }
  memory.known = true;
  saveMemory(player, memory);
  greetedThisSession.add(player.id);
}

// Greet players already in the world when the script loads.
for (const player of world.getAllPlayers()) {
  onPlayerJoin(player);
}

world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {
  if (initialSpawn) onPlayerJoin(player);
});

world.afterEvents.playerLeave.subscribe(() => {
  greetedThisSession = new Set();
});

world.afterEvents.chatSend.subscribe((event) => {
  const { sender, message } = event;
  if (!sender || sender.typeId !== "minecraft:player") return;

  const memory = loadMemory(sender);
  const lower = message.toLowerCase().trim();

  // Direct address or a command word both trigger the shade.
  const addressed = lower.includes("shade") || lower.startsWith("remember") ||
    lower === "memory" || lower.startsWith("what do you remember") ||
    lower === "forget everything" || lower === "clear memory";

  if (!addressed) return;

  if (handleMemoryCommands(sender, message, memory)) return;
  sendReply(sender, findReply(message));
});

// Occasional idle whisper near its owner for atmosphere.
system.runInterval(() => {
  for (const player of world.getAllPlayers()) {
    if (Math.random() > 0.05) continue;
    const shades = player.dimension.getEntities({
      type: "umbra:grinning_shade",
      location: player.location,
      maxDistance: 10
    });
    if (shades.length > 0 && Math.random() < 0.5) {
      player.sendMessage({
        rawtext: [{ text: "§8[§5Grinning Shade§8] §f" }, { text: pick(["...hehehe...", "The night is quiet. Too quiet.", "Stay close. I smell something moving."]) }]
      });
    }
  }
}, 1200);
