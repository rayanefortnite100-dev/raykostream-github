require("dotenv").config();
const { Client, GatewayIntentBits, EmbedBuilder, ActivityType, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");
const http = require("http");

const token = process.env.DISCORD_BOT_TOKEN;
if (!token) { console.error("DISCORD_BOT_TOKEN manquant"); process.exit(1); }

const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages] });
const NOTIFY_CHANNEL = process.env.NOTIFY_CHANNEL_ID || "1333125256445038773";
const PORT = process.env.PORT || 3000;
const SITE_URL = (process.env.SITE_URL || "https://raykowebsite.site").replace(/\/$/, "");
const BOT_SECRET = process.env.BOT_SECRET || "";

client.once("ready", () => {
  console.log(`Bot RaykoStream connecté en tant que ${client.user.tag}`);
  client.user.setPresence({
    activities: [{ name: "Regarde RaykoStream (raykowebsite.site)", type: ActivityType.Streaming, url: "https://www.twitch.tv/raykostream" }],
    status: "online"
  });
});

client.on("interactionCreate", async (interaction) => {
  if (interaction.isChatInputCommand()) {
    if (interaction.commandName === "ping") await interaction.reply("Pong ! RaykoStream en ligne.");
    if (interaction.commandName === "statut") {
      const embed = new EmbedBuilder().setTitle("RaykoStream").setDescription("Site : https://raykowebsite.site").setColor(0x8b5cf6);
      await interaction.reply({ embeds: [embed] });
    }
    return;
  }

  // Boutons Oui / Non pour approuver le VIP
  if (interaction.isButton()) {
    const [action, username] = interaction.customId.split(":");
    if (action === "vip_approve") {
      await interaction.deferUpdate();
      try {
        const r = await fetch(SITE_URL + "/api/payment/approve", {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Bot-Secret": BOT_SECRET },
          body: JSON.stringify({ username })
        });
        const d = await r.json();
        if (r.ok && d.ok) {
          await interaction.editReply({ content: `✅ **${username}** a reçu l'accès VIP.`, components: [] });
        } else {
          await interaction.editReply({ content: `❌ Erreur pour **${username}** : ${d.error || "inconnue"}`, components: [] });
        }
      } catch (e) {
        await interaction.editReply({ content: `❌ Erreur réseau.`, components: [] });
      }
    }
    if (action === "vip_reject") {
      await interaction.deferUpdate();
      await interaction.editReply({ content: `⛔ **${username}** : demande rejetée.`, components: [] });
    }
  }
});

// Serveur HTTP pour recevoir les notifications de paiement depuis le site
const server = http.createServer(async (req, res) => {
  if (req.method === "POST" && req.url === "/notify") {
    let body = "";
    req.on("data", c => body += c);
    req.on("end", async () => {
      try {
        const data = JSON.parse(body || "{}");
        const username = data.username || "Inconnu";
        const channel = await client.channels.fetch(NOTIFY_CHANNEL);
        if (channel) {
          const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId(`vip_approve:${username}`).setLabel("Oui").setStyle(ButtonStyle.Success),
            new ButtonBuilder().setCustomId(`vip_reject:${username}`).setLabel("Non").setStyle(ButtonStyle.Danger)
          );
          await channel.send({ content: `💰 **${username}** a payé la VIP ! Valider ?`, components: [row] });
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      } catch (e) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: e.message }));
      }
    });
    return;
  }
  res.writeHead(200); res.end("RaykoStream bot OK");
});

server.listen(PORT, () => console.log(`Bot HTTP server on port ${PORT}`));
client.login(token);
