const { ChannelType, PermissionFlagsBits } = require('discord.js');

async function createCaseChannel(interaction, caseType) {
  const guild = interaction.guild;
  const user = interaction.user;

  /* ===== map ประเภทคดี ===== */
  const caseNames = {
    normal: "📁-คดีปกติ",
    take2: "✌️-take2",
    orange_red: "🚨-ส้มแดง",
    store: "🏪-งัดร้าน"
  };

  const caseTexts = {
    normal: "คดีปกติ",
    take2: "Take2",
    orange_red: "คดีส้ม-แดง",
    store: "งัดร้าน"
  };

  const baseName = caseNames[caseType] || "📁-คดี";
  const caseTypeText = caseTexts[caseType] || caseType;

  const channel = await guild.channels.create({
    name: `${baseName}-${user.username}`,
    type: ChannelType.GuildText,
    permissionOverwrites: [
      {
        id: guild.roles.everyone,
        deny: [PermissionFlagsBits.ViewChannel],
      },
      {
        id: user.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.AttachFiles,
        ],
      },
    ],
  });

  await interaction.reply({
    content: `✅ สร้างห้อง ${channel} แล้ว`,
    ephemeral: true,
  });

  await channel.send({
    content:
`✅ **สร้างห้อง #${channel.name} เรียบร้อย**
📂 ประเภท: **${caseTypeText}**

⏱️ จำกัดเวลา: 30 นาที
📸 ต้องมีรูปภาพภายในเวลาที่กำหนด`,
  });

  setTimeout(async () => {
    try {
      await channel.send('⏰ หมดเวลา 30 นาทีแล้ว');
    } catch (err) {}
  }, 30 * 60 * 1000);
}

module.exports = { createCaseChannel };