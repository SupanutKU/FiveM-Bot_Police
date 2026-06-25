const { SlashCommandBuilder } = require('discord.js');
const fs = require('fs');

const LOG_CHANNEL_ID = '1517093906775543868';

module.exports = {
  data: new SlashCommandBuilder()
    .setName('restorecases')
    .setDescription('กู้ข้อมูลเคสจากห้องบันทึกคดี'),

  async execute(interaction) {

    await interaction.deferReply({ flags: 64 });

    const logChannel = interaction.guild.channels.cache.get(LOG_CHANNEL_ID);

    if (!logChannel) {
      return interaction.editReply('❌ ไม่พบห้อง log');
    }

    let cases = [];
    let restored = 0;
    let lastId;
    const seen = new Set();

    while (true) {

      const messages = await logChannel.messages.fetch({
        limit: 100,
        before: lastId
      });

      if (!messages.size) break;

      for (const msg of messages.values()) {

        if (seen.has(msg.id)) continue;
        seen.add(msg.id);

        if (!msg.embeds.length) continue;

        const embed = msg.embeds[0];
        if (!embed.description) continue;

        const desc = embed.description;

        const officerMatch = desc.match(/<@!?(\d+)>/);
        if (!officerMatch) continue;

        const officer = officerMatch[1];

        const helpers = [...desc.matchAll(/<@!?(\d+)>/g)]
          .slice(1)
          .map(m => m[1]);

        const newCase = {
          id: Date.now() + Math.random(),
          officer,
          helpers,
          type: 'normal',
          createdAt: msg.createdTimestamp,
          logMessageId: msg.id
        };

        cases.push(newCase);
        restored++;

      }

      lastId = messages.last().id;

      if (messages.size < 100) break;

    }

    if (!fs.existsSync('./data')) {
      fs.mkdirSync('./data');
    }

    fs.writeFileSync('./data/cases.json', JSON.stringify({ cases }, null, 2));

    interaction.client.cases = cases;

    return interaction.editReply(`✅ กู้ข้อมูลสำเร็จ ${restored} เคส`);

  }
};