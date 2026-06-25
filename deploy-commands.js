require('dotenv').config();
const { REST, Routes, SlashCommandBuilder } = require('discord.js');

const commands = [

  new SlashCommandBuilder()
    .setName('setup')
    .setDescription('แสดงปุ่มเปิดคดี'),

  new SlashCommandBuilder()
    .setName('casecount')
    .setDescription('นับจำนวนเคส')
    .addUserOption(option =>
      option.setName('user')
      .setDescription('เลือกตำรวจ')
      .setRequired(true)
    )
    .addStringOption(option =>
      option.setName('start')
      .setDescription('วันเริ่ม YYYY-MM-DD')
      .setRequired(true)
    )
    .addStringOption(option =>
      option.setName('end')
      .setDescription('วันจบ YYYY-MM-DD')
      .setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName('restorecases')
    .setDescription('กู้ข้อมูลเคสจากห้องบันทึกคดี')

].map(cmd => cmd.toJSON());

const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);

(async () => {
  try {

    console.log('⏳ Deploying slash commands...');

    await rest.put(
      Routes.applicationGuildCommands(
        process.env.CLIENT_ID,
        process.env.GUILD_ID
      ),
      { body: commands }
    );

    console.log('✅ Slash commands deployed');

  } catch (err) {
    console.error(err);
  }
})();