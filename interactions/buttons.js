const fs = require('fs');
const path = require('path');
const {
  EmbedBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle
} = require('discord.js');

const exportDutyExcel = require('../duty/exportDutyExcel');
const exportExcel = require('../utils/excelExport');
const weeklySummary = require('../jobs/weeklySummary');

const DATA_PATH = path.join(__dirname, '../data/cases.json');

/* ===== ตั้งค่า ROLE หัวหน้า ===== */
const HEAD_ROLE_ID = '1517099270841303101';

/* ===== โหลดข้อมูลเคส ===== */
function loadCases() {
  if (!fs.existsSync(DATA_PATH)) return [];

  try {
    const data = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));

    if (Array.isArray(data)) return data; // เผื่อไฟล์เป็น []
    if (data.cases && Array.isArray(data.cases)) return data.cases;

    return [];

  } catch (err) {
    console.error("อ่าน cases.json ไม่สำเร็จ:", err);
    return [];
  }
}

module.exports = async (interaction) => {
  if (!interaction.isButton() && !interaction.isStringSelectMenu()) return;

  /* 🔒 LOCK interaction ทันที ป้องกัน Interaction Failed */
  if (!interaction.deferred && !interaction.replied) {
    await interaction.deferReply({ ephemeral: true }).catch(() => {});
  }

  const id = interaction.customId;
  const cases = loadCases();

  /* =========================
     เช็คเคสตัวเอง
     ========================= */
  if (id === 'check_my_case') {
    const myCases = cases.filter(c => c.officer === interaction.user.id);

    const count = { normal: 0, take2: 0, orange_red: 0 };

    for (const c of myCases) {
      if (c.type === 'normal' || c.type === 'คดีปกติ') count.normal++;
      else if (c.type === 'take2' || c.type === 'Take2') count.take2++;
      else if (c.type === 'orange_red' || c.type === 'คดีส้ม-แดง') count.orange_red++;
    }

    const embed = new EmbedBuilder()
      .setColor('#2b2d31')
      .setAuthor({
        name: `สรุปเคสของ ${interaction.user.username}`,
        iconURL: interaction.user.displayAvatarURL(),
      })
      .addFields(
        { name: '📁 คดีปกติ', value: `${count.normal} คดี`, inline: true },
        { name: '✌️ Take2', value: `${count.take2} คดี`, inline: true },
        { name: '🔴 คดีส้ม-แดง', value: `${count.orange_red} คดี`, inline: true },
        { name: '📊 รวมทั้งหมด', value: `${myCases.length} คดี` }
      );

    return interaction.editReply({ embeds: [embed] });
  }

  /* =========================
     🔍 เช็คเคสรายบุคคล (หัวหน้าเท่านั้น)
     ========================= */
  if (id === 'check_user_personal') {
    const member =
      interaction.member ??
      (await interaction.guild.members.fetch(interaction.user.id).catch(() => null));

    if (!member)
      return interaction.editReply('❌ ไม่สามารถตรวจสอบสิทธิ์ได้');

    if (!member.roles.cache.has(HEAD_ROLE_ID))
      return interaction.editReply('❌ ฟังก์ชันนี้สำหรับ **ยศหัวหน้าเท่านั้น**');

    if (!cases.length)
      return interaction.editReply('❌ ยังไม่มีข้อมูลคดีในระบบ');

    const uniqueOfficers = [...new Set(cases.map(c => c.officer))];

    const options = uniqueOfficers.slice(0, 25).map(userId => {
      const user = interaction.guild.members.cache.get(userId);
      return {
        label: user ? user.user.username : `Unknown (${userId})`,
        value: userId
      };
    });

    const selectMenu = new StringSelectMenuBuilder()
      .setCustomId('select_officer_for_case')
      .setPlaceholder('เลือกเจ้าหน้าที่')
      .addOptions(options);

    const row = new ActionRowBuilder().addComponents(selectMenu);

    return interaction.editReply({
      content: 'กรุณาเลือกเจ้าหน้าที่:',
      components: [row]
    });
  }

  /* =========================
     เลือกเจ้าหน้าที่
     ========================= */
  if (interaction.isStringSelectMenu() && id === 'select_officer_for_case') {
    const officerId = interaction.values[0];

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`case_week_${officerId}`)
        .setLabel('📅 สัปดาห์นี้')
        .setStyle(ButtonStyle.Success),

      new ButtonBuilder()
        .setCustomId(`case_all_${officerId}`)
        .setLabel('📁 ทั้งหมด')
        .setStyle(ButtonStyle.Secondary)
    );

    return interaction.editReply({
      content: 'เลือกรูปแบบการเช็ค:',
      components: [row]
    });
  }

  /* =========================
     เลือกช่วงเวลา
     ========================= */
  if (id.startsWith('case_week_') || id.startsWith('case_all_')) {
    const officerId = id.split('_').pop();
    const isWeek = id.startsWith('case_week_');

    let filteredCases = cases.filter(c => c.officer === officerId);

    if (isWeek) {
      const now = new Date();
      const first = new Date(now.setDate(now.getDate() - now.getDay()));
      const last = new Date(first);
      last.setDate(first.getDate() + 6);

      filteredCases = filteredCases.filter(c => {
        if (!c.date) return false;
        const caseDate = new Date(c.date);
        return caseDate >= first && caseDate <= last;
      });
    }

    const count = { normal: 0, take2: 0, orange_red: 0 };

    for (const c of filteredCases) {
      if (c.type === 'normal' || c.type === 'คดีปกติ') count.normal++;
      else if (c.type === 'take2' || c.type === 'Take2') count.take2++;
      else if (c.type === 'orange_red' || c.type === 'คดีส้ม-แดง') count.orange_red++;
    }

    const user = await interaction.guild.members.fetch(officerId).catch(() => null);

    const embed = new EmbedBuilder()
      .setColor('#5865f2')
      .setAuthor({
        name: `สรุปเคสของ ${user ? user.user.username : officerId}`,
        iconURL: user ? user.user.displayAvatarURL() : null
      })
      .addFields(
        { name: '📁 คดีปกติ', value: `${count.normal} คดี`, inline: true },
        { name: '✌️ Take2', value: `${count.take2} คดี`, inline: true },
        { name: '🔴 คดีส้ม-แดง', value: `${count.orange_red} คดี`, inline: true },
        { name: '📊 รวมทั้งหมด', value: `${filteredCases.length} คดี` }
      );

    return interaction.editReply({
      content: null,
      embeds: [embed],
      components: []
    });
}
  /* =========================
     เพิ่มชื่อตัวเองในเคส
     ========================= */
  if (id === 'add_helper') {
    const member = interaction.member;

    if (!member.roles.cache.has(HEAD_ROLE_ID)) {
      return interaction.editReply(
        '❌ ฟังก์ชันนี้อนุญาตเฉพาะ **ยศหัวหน้า** เท่านั้น'
      );
    }

    const modal = new ModalBuilder()
      .setCustomId('add_helper_modal')
      .setTitle('ขอเพิ่มชื่อตัวเองในเคส');

    const linkInput = new TextInputBuilder()
      .setCustomId('case_message_link')
      .setLabel('ลิงก์ข้อความจากห้องบันทึกคดี')
      .setStyle(TextInputStyle.Short)
      .setRequired(true);

    modal.addComponents(
      new ActionRowBuilder().addComponents(linkInput)
    );

    return interaction.showModal(modal);
  }

  /* ===== Export Excel ===== */
 if (id === 'export_excel') {
  try {
    const filePath = await exportDutyExcel();

    return interaction.editReply({
      content: '📊 ส่งออก Excel จากระบบเวรเรียบร้อย',
      files: [filePath]
    });
  } catch (err) {
    console.error(err);
    return interaction.editReply('❌ Export Excel จาก DB ไม่สำเร็จ');
  }
}


  /* ===== Weekly Summary ===== */
  if (id === 'weekly_summary') {
    const summary = weeklySummary(cases);
    return interaction.editReply(
      `📊 เคสในสัปดาห์นี้ทั้งหมด ${summary.length} คดี`
    );
  }
};

