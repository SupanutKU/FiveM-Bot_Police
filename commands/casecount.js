const { SlashCommandBuilder } = require("discord.js");

const LOG_CHANNEL_ID = "1517093906775543868"; // ใส่ไอดีห้อง log

module.exports = {
  data: new SlashCommandBuilder()
    .setName("casecount")
    .setDescription("นับเคสจากห้อง log")

    .addUserOption(option =>
      option.setName("user")
        .setDescription("เลือกตำรวจ")
        .setRequired(true)
    )

    .addStringOption(option =>
      option.setName("start")
        .setDescription("วันเริ่ม YYYY-MM-DD")
        .setRequired(true)
    )

    .addStringOption(option =>
      option.setName("end")
        .setDescription("วันจบ YYYY-MM-DD")
        .setRequired(true)
    ),

  async execute(interaction) {

    await interaction.deferReply();

    const user = interaction.options.getUser("user");
    const start = new Date(interaction.options.getString("start"));
    const end = new Date(interaction.options.getString("end"));
    end.setHours(23,59,59,999);

    const channel = await interaction.client.channels.fetch(LOG_CHANNEL_ID);

    let lastId;
    let loops = 0;

    let caseCount = 0;
    let assistCount = 0;

    while (loops < 20) {
      loops++;

      const options = { limit: 100 };
      if (lastId) options.before = lastId;

      const messages = await channel.messages.fetch(options);
      if (messages.size === 0) break;

      for (const msg of messages.values()) {

        const msgDate = msg.createdAt;

        if (msgDate < start) continue;
        if (msgDate > end) continue;

        const embed = msg.embeds[0];
        if (!embed) continue;

        const officerField = embed.fields?.find(f => f.name.includes("ลงคดี"));
        const helperField = embed.fields?.find(f => f.name.includes("ผู้ช่วย"));

        // คนลงคดี
        if (officerField && officerField.value.includes(user.id)) {
          caseCount++;
        }

        // ผู้ช่วย
        if (helperField && helperField.value.includes(user.id)) {
          assistCount++;
        }

      }

      lastId = messages.last().id;

    }

    const total = caseCount + assistCount;

    await interaction.editReply(
`👮 ${user.username}

📁 ลงคดี: ${caseCount}
🛠 ผู้ช่วย: ${assistCount}

📊 รวมทั้งหมด: **${total} เคส**`
    );

  }
};