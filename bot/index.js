require("dotenv").config();
const { Client, GatewayIntentBits, EmbedBuilder } = require("discord.js");

const token = process.env.DISCORD_BOT_TOKEN;
if (!token) { console.error("DISCORD_BOT_TOKEN manquant"); process.exit(1); }

const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages] });

client.once("ready", () => {
  console.log(`Bot RaykoStream connecté en tant que ${client.user.tag}`);
  client.user.setActivity("RaykoStream", {
  type: 0,
  buttons: [
    { label: "Regarder RaykoStream", url: "https://raykowebsite.site" },
    { label: "Twitch", url: "https://www.twitch.tv/raykostream" }
  ]
});
});

client.on("interactionCreate", async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  if (interaction.commandName === "ping") {
    await interaction.reply("Pong ! RaykoStream en ligne.");
  }
  if (interaction.commandName === "statut") {
    const embed = new EmbedBuilder().setTitle("RaykoStream").setDescription("Site : https://raykowebsite.site").setColor(0x8b5cf6);
    await interaction.reply({ embeds: [embed] });
  }
});

client.login(token);
