require('dotenv').config();

const express = require('express');
const app = express();

app.get('/', (req, res) => {
  res.send('Bot Police is running');
});

app.listen(process.env.PORT || 3000, () => {
  console.log('Web server ready');
});

/* ================= CONFIG ================= */
const LOG_CHANNEL_ID = '1517093906775543868';
const APPROVE_CHANNEL_ID = '1517093937049899008';
const CASE_LEADER_ROLE_ID = '1517099270841303101';
const ALLOWED_ROLES = [
  '1517099227560284190',
  '1517099270841303101',
];
const POLICE_ROLE_ID = "1517099227560284190";
const POLICE_CATEGORY_ID = "1498628883061276703";
const CASE_EDIT_ROLES = [
  '1517099270841303101',
];
const CASE_EDIT_LOG_CHANNEL = '1517112636691709982';
const HEAD_ROLE_ID = '1517099270841303101';
const IMPOUND_LOG_CHANNEL_ID = "1517128308884770868"; // ห้อง Log ยึดรถ
const RELEASE_LOG_CHANNEL_ID = "1517128331982798869";  // ห้อง Log คืนรถ
const IMPOUND_FORUM_ID = "1517131991357722637";
const COMMAND_ROLE_ID = "1517099270841303101";
const OFFICER_LOG_CHANNEL_ID = "1517140441668124855";
/* ================= DISCORD ================= */
const {
  Client,
  GatewayIntentBits,
  Partials,
  Events,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  PermissionFlagsBits,
  EmbedBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  UserSelectMenuBuilder,
  StringSelectMenuBuilder,
} = require('discord.js');
const fs = require('fs');
const IMPOUND_FILE = "./impound_vehicle.json";
const path = require('path');
async function getMemberName(guild, userId) {
  try {
    const member = await guild.members.fetch(userId);
    return member.displayName; // ชื่อในเซิร์ฟเวอร์
  } catch {
    return `ไม่พบผู้ใช้ (${userId})`;
  }
}
function getThaiISOString() {
  const now = new Date();
  const thaiTime = new Date(
    now.toLocaleString("en-US", { timeZone: "Asia/Bangkok" })
  );
  return thaiTime.toISOString();
}
function loadImpounds() {
    if (!fs.existsSync(IMPOUND_FILE)) {
        fs.writeFileSync(IMPOUND_FILE, "[]");
    }

    return JSON.parse(
        fs.readFileSync(IMPOUND_FILE, "utf8")
    );
}

function saveImpounds(data) {
    fs.writeFileSync(
        IMPOUND_FILE,
        JSON.stringify(data, null, 2)
    );
}
function loadOfficers() {

    if (!fs.existsSync("./police_officers.json")) {
        fs.writeFileSync(
            "./police_officers.json",
            "[]"
        );
    }

    return JSON.parse(
        fs.readFileSync(
            "./police_officers.json",
            "utf8"
        )
    );
}

function saveOfficers(data) {

    fs.writeFileSync(
        "./police_officers.json",
        JSON.stringify(
            data,
            null,
            2
        )
    );
}

/* ================= CLIENT ================= */
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers // ✅ เพิ่ม
  ],
  partials: [Partials.Message]
});

const dutyListener = require('./duty/dutyListener');
dutyListener(client);

async function safeReply(interaction, options) {
  if (interaction.replied || interaction.deferred) {
    return interaction.followUp(options);
  }
  return interaction.reply(options);
}

async function safeEdit(interaction, options) {
  if (interaction.replied || interaction.deferred) {
    return interaction.editReply(options);
  } else {
    return interaction.reply(options);
  }
}

/* ✅ FIX 1: INIT COMMANDS */
client.commands = new Map();
const commandsPath = path.join(__dirname, 'commands');
const commandFiles = fs.readdirSync(commandsPath).filter(f => f.endsWith('.js'));

for (const file of commandFiles) {
  const command = require(`./commands/${file}`);
  client.commands.set(command.data.name, command);
}

/* ================= DATA ================= */
const DATA_PATH = path.join(__dirname, 'data/cases.json');
if (!fs.existsSync(path.join(__dirname, 'data'))) {
  fs.mkdirSync(path.join(__dirname, 'data'));
}

function loadCases() {
  if (!fs.existsSync(DATA_PATH)) return [];
  return JSON.parse(fs.readFileSync(DATA_PATH, 'utf8')).cases || [];
}
function getThisWeekRange() {
  const now = new Date();
  const day = now.getDay(); // 0 = อาทิตย์

  const start = new Date(now);
  start.setDate(now.getDate() - day);
  start.setHours(0, 0, 0, 0);

  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  end.setHours(23, 59, 59, 999);

  return { start, end };
}
function formatThaiDate(date) {
  return date.toLocaleDateString('th-TH', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  });
}

function parseThaiDate(str) {
  if (!str || typeof str !== 'string') return null;

  // ตัดทุกอย่างที่ไม่ใช่ตัวเลขกับ /
  const clean = str.trim().match(/\d{1,2}\/\d{1,2}\/\d{4}/);
  if (!clean) return null;

  const [d, m, y] = clean[0].split('/').map(Number);
  return new Date(y - 543, m - 1, d);
}



function saveCases(cases) {
  fs.writeFileSync(DATA_PATH, JSON.stringify({ cases }, null, 2));
}

/* ================= MEMORY ================= */
const caseRooms = new Map();

/* ================= READY ================= */
client.once(Events.ClientReady, () => {

  console.log(`✅ Logged in as ${client.user.tag}`);

  // ✅ โหลดเคสเข้า memory
  client.cases = loadCases();

  console.log(`📁 โหลดเคส ${client.cases.length} เคส`);

});
async function lockPoliceCategory(guild) {
  const category = await guild.channels.fetch(POLICE_CATEGORY_ID);
  if (!category) return;

  console.log('🔒 POLICE category locked');
}
/* ===== AUTO REMOVE CASE WHEN LOG MESSAGE DELETED ===== */
client.on(Events.MessageDelete, async (message) => {
  if (!message.guild) return;

  try {
    const cases = loadCases();
    const before = cases.length;

    const updatedCases = cases.filter(
      c => c.logMessageId !== message.id
    );

    if (updatedCases.length !== before) {
      saveCases(updatedCases);
      console.log(`🗑 ลบเคสที่ผูกกับ log ${message.id}`);
    }

  } catch (err) {
    console.error('DELETE CASE ERROR:', err);
  }
});
/* ================= CREATE CASE CHANNEL ================= */
async function createCaseChannel(interaction, caseType) {
  const guild = interaction.guild;
  const user = interaction.user;

  await lockPoliceCategory(guild);
    /* ===== ตั้งชื่อห้องตามประเภทคดี ===== */
  let channelPrefix = "📁-คดี";

  if (caseType === "normal") channelPrefix = "📁-คดีปกติ";
  if (caseType === "take2") channelPrefix = "✌️-take2";
  if (caseType === "orange_red") channelPrefix = "🚨-ส้มแดง";
  if (caseType === "store") channelPrefix = "🏪-งัดร้าน";

  const channel = await guild.channels.create({
    name: `${channelPrefix}-${user.username}`,
    type: ChannelType.GuildText,
    parent: POLICE_CATEGORY_ID,
    permissionOverwrites: [
      // ❌ everyone
      {
        id: guild.roles.everyone.id,
        deny: [PermissionFlagsBits.ViewChannel]
      },

      // ✅ POLICE role
      {
        id: POLICE_ROLE_ID,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory
        ]
      },

      // ✅ เจ้าของคดี
      {
        id: user.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.ManageChannels
        ]
      },

      // 🤖 bot
      {
        id: interaction.client.user.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.ManageChannels
        ]
      }
    ]
  });

  // ✅ REGISTER ROOM
 caseRooms.set(channel.id, {
  ownerId: user.id,
  caseType,
  hasImage: false,
  tagged: new Set(),
  imageUrl: null,
  lastActive: Date.now() // ✅ เพิ่ม
});

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('submit_case')
      .setLabel('📤 ส่งคดี')
      .setStyle(ButtonStyle.Success),

    new ButtonBuilder()
      .setCustomId('delete_case')
      .setLabel('🗑️ ลบห้อง')
      .setStyle(ButtonStyle.Danger)
  );

  await interaction.editReply(`✅ สร้างห้อง ${channel} เรียบร้อย`);

  await channel.send({
    content:
      `👤 เจ้าของห้อง: <@${user.id}>\n` +
      `📂 ประเภทคดี: ${caseType}\n\n` +
      `📸 ต้องส่งรูปก่อน\n🏷️ แท็กผู้ช่วย`,
    components: [row]
  });
}
/* ================= MESSAGE TRACK ================= */
client.on(Events.MessageCreate, msg => {
  if (msg.author.bot || !msg.guild) return;
  const room = caseRooms.get(msg.channel.id);
  if (!room) return;

  room.lastActive = Date.now(); // ✅ เพิ่ม

  if (msg.attachments.size) {
    const att = msg.attachments.first();
    if (att?.contentType?.startsWith('image/')) {
      room.hasImage = true;
      room.imageUrl = att.url;
    }
  }

  for (const u of msg.mentions.users.values()) {
    if (u.id !== msg.author.id) room.tagged.add(u.id);
  }
});
setInterval(async () => {
  const now = Date.now();

  for (const [channelId, room] of caseRooms.entries()) {
    // ❗ 30 นาทีไม่มีการใช้งาน
    if (now - room.lastActive > 30 * 60 * 1000) {
      const channel = client.channels.cache.get(channelId);
      if (channel) {
        await channel.send('⏰ ห้องนี้ไม่มีการใช้งานเกิน 30 นาที ระบบจะลบอัตโนมัติ');
        setTimeout(() => channel.delete().catch(() => {}), 5000);
      }
      caseRooms.delete(channelId);
    }
  }
}, 30 * 60 * 1000);


/* ======================
   INTERACTION HANDLER
====================== */

client.on(Events.InteractionCreate, async (interaction) => {

  /* ===== SLASH COMMAND ===== */
  if (interaction.isChatInputCommand()) {

    const command = client.commands.get(interaction.commandName);
    if (!command) return;

      try {

    await command.execute(interaction);

  } catch (error) {

    console.error(error);

    if (interaction.replied || interaction.deferred) {

      await interaction.editReply('❌ เกิดข้อผิดพลาด');

    } else {

      await interaction.reply({
        content: '❌ เกิดข้อผิดพลาด',
        flags: 64
      });

    }

  }

    return;
  }

  try {

    const i = interaction;

    /* ===== MAP CUSTOM ID ===== */
    const caseMap = {
      case_normal: 'normal',
      case_take2: 'take2',
      case_red: 'orange_red',
      case_store: 'store'
    };

    /* ===== CREATE CASE ===== */
if (i.isButton() && caseMap[i.customId]) {
  await i.deferReply({ ephemeral: true });
  return createCaseChannel(i, caseMap[i.customId]);
}

/* ===== SUBMIT CASE ===== */
if (i.isButton() && i.customId === 'submit_case') {

  const room = caseRooms.get(i.channel.id);

  if (!room) {
    return i.reply({ content: '❌ ห้องนี้ไม่ใช่ห้องคดี', ephemeral: true });
  }

  const isOwner = i.user.id === room.ownerId;
  const isHelper = room.tagged.has(i.user.id);

  if (!isOwner && !isHelper) {
    return i.reply({
      content: '❌ เฉพาะเจ้าของคดีหรือผู้ช่วยเท่านั้น',
      ephemeral: true
    });
  }

  if (!room.hasImage) {
    return i.reply({
      content: '❌ ต้องส่งรูปก่อนถึงจะส่งคดีได้',
      ephemeral: true
    });
  }

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('confirm_submit')
      .setLabel('✅ ยืนยันส่งคดี')
      .setStyle(ButtonStyle.Success),

    new ButtonBuilder()
      .setCustomId('cancel_submit')
      .setLabel('❌ ยกเลิก')
      .setStyle(ButtonStyle.Secondary)
  );

  return i.reply({
    content: '📤 กรุณายืนยันการส่งคดี',
    components: [row],
    ephemeral: true
  });
}

/* ===== CONFIRM SUBMIT ===== */
if (i.isButton() && i.customId === 'confirm_submit') {
  await i.deferReply({ ephemeral: true });

  const room = caseRooms.get(i.channel.id);
  if (!room) {
    return i.editReply('❌ ไม่พบข้อมูลคดี');
  }

  const cases = loadCases();

  const newCase = {
    id: Date.now(),
    officer: room.ownerId,
    type: room.caseType,
    helpers: [...room.tagged],
    createdAt: getThaiISOString(),
    imageUrl: room.imageUrl
  };

  const helpersText =
    newCase.helpers.length
      ? newCase.helpers.map(id => `<@${id}>`).join(', ')
      : 'ไม่มี';

  /* ===== แยกประเภทคดี ===== */
  let caseTitle = "📁 บันทึกคดี";
  let caseTypeText = "คดีทั่วไป";

  if (room.caseType === "normal") {
    caseTitle = "📁 บันทึกคดี (คดีปกติ)";
    caseTypeText = "คดีปกติ";
  }

  if (room.caseType === "take2") {
    caseTitle = "✌️ บันทึกคดี (Take2)";
    caseTypeText = "Take2";
  }

  if (room.caseType === "orange_red") {
    caseTitle = "🚨 บันทึกคดี (คดีส้ม-แดง)";
    caseTypeText = "คดีส้ม-แดง";
  }

  if (room.caseType === "store") {
    caseTitle = "🏪 บันทึกคดี (งัดร้าน)";
    caseTypeText = "งัดร้าน";
  }

  const createdAt = new Date();

const embed = new EmbedBuilder()
  .setColor(0x2ecc71)
  .setTitle(caseTitle)
  .setDescription(
    `📂 ประเภทคดี\n${caseTypeText}\n\n` +
    `👮 คนลงคดี\n<@${newCase.officer}>\n\n` +
    `🛠 ผู้ช่วย\n${helpersText}\n\n` +
    `🕒 เวลา\n${createdAt.toLocaleString("th-TH", {
      timeZone: "Asia/Bangkok",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    })}`
  )
  .setImage(newCase.imageUrl)
  .addFields(
    {
      name: "Officer Discord ID",
      value: newCase.officer,
      inline: false
    },
    {
      name: "Helper Discord IDs",
      value: newCase.helpers?.length
        ? newCase.helpers.join(",")
        : "-",
      inline: false
    }
  )
  .setTimestamp(createdAt)
  .setFooter({ text: "Bot Police" });

const logChannel = await i.guild.channels.fetch(LOG_CHANNEL_ID);
const logMsg = await logChannel.send({ embeds: [embed] });

newCase.logMessageId = logMsg.id;
newCase.createdAt = createdAt.toISOString();

cases.push(newCase);
saveCases(cases);

await i.editReply("✅ ส่งคดีเรียบร้อย");

await i.channel.send(
  `📌 บันทึกคดีแล้ว\n🔗 https://discord.com/channels/${i.guild.id}/${LOG_CHANNEL_ID}/${logMsg.id}`
);

caseRooms.delete(i.channel.id);

setTimeout(() => {
  i.channel.delete().catch(() => {});
}, 3000);
}

/* ===== DELETE CASE CHANNEL ===== */
if (i.isButton() && i.customId === 'delete_case') {
  await i.deferReply({ ephemeral: true });

  const room = caseRooms.get(i.channel.id);
  if (!room) {
    return i.editReply('❌ ห้องนี้ไม่ใช่ห้องคดี');
  }

  const isOwner = i.user.id === room.ownerId;
  const isPolice = i.member.roles.cache.has(POLICE_ROLE_ID);

  if (!isOwner && !isPolice) {
    return i.editReply('❌ คุณไม่มีสิทธิ์ลบห้องนี้');
  }

  await i.editReply('🗑️ กำลังลบห้อง...');
  await i.channel.delete().catch(console.error);
}
/* ================================================= */
/* ================= CASE EDIT ===================== */
/* ================================================= */

if (i.isButton() && i.customId === 'case_edit_manage') {

  const hasPermission =
    i.member.roles.cache.some(role =>
      CASE_EDIT_ROLES.includes(role.id)
    );

  if (!hasPermission) {
    return i.reply({
      content: '❌ คุณไม่มีสิทธิ์แก้ไขเคส',
      ephemeral: true
    });
  }

  const menu = new UserSelectMenuBuilder()
    .setCustomId('case_edit_select_officer')
    .setPlaceholder('เลือกเจ้าหน้าที่')
    .setMinValues(1)
    .setMaxValues(1);

  return i.reply({
    content: '⚙️ เลือกเจ้าหน้าที่ที่ต้องการแก้ไข',
    components: [
      new ActionRowBuilder().addComponents(menu)
    ],
    ephemeral: true
  });
}

/* ===== เลือกเจ้าหน้าที่ ===== */

if (
  i.isUserSelectMenu() &&
  i.customId === 'case_edit_select_officer'
) {

  const officerId = i.values[0];

  const cases = loadCases();

  const normalCases = cases.filter(
    c =>
      c.officer === officerId &&
      c.type === 'normal'
  ).length;

  const take2Cases = cases.filter(
    c =>
      c.officer === officerId &&
      c.type === 'take2'
  ).length;

  const orangeRedCases = cases.filter(
    c =>
      c.officer === officerId &&
      c.type === 'orange_red'
  ).length;

  const storeCases = cases.filter(
    c =>
      c.officer === officerId &&
      c.type === 'store'
  ).length;

  const totalCases =
    normalCases +
    take2Cases +
    orangeRedCases +
    storeCases;

  const row =
    new ActionRowBuilder().addComponents(

      new ButtonBuilder()
        .setCustomId(
          `case_add_${officerId}`
        )
        .setLabel('➕ เพิ่มเคส')
        .setStyle(ButtonStyle.Success),

      new ButtonBuilder()
        .setCustomId(
          `case_remove_${officerId}`
        )
        .setLabel('➖ ลดเคส')
        .setStyle(ButtonStyle.Primary),

      new ButtonBuilder()
        .setCustomId(
          `case_deleteall_${officerId}`
        )
        .setLabel('🗑️ ลบทั้งหมด')
        .setStyle(ButtonStyle.Danger)
    );

  const embed = new EmbedBuilder()
    .setColor(0xf39c12)
    .setTitle('⚙️ จัดการเคส')
    .setDescription(
      `👮 เจ้าหน้าที่ <@${officerId}>`
    )
    .addFields(
      {
        name: '📁 คดีปกติ',
        value: String(normalCases),
        inline: true
      },
      {
        name: '✌️ Take2',
        value: String(take2Cases),
        inline: true
      },
      {
        name: '🔴 ส้ม-แดง',
        value: String(orangeRedCases),
        inline: true
      },
      {
        name: '🏪 งัดร้าน',
        value: String(storeCases),
        inline: true
      },
      {
        name: '📊 รวมทั้งหมด',
        value: `${totalCases} เคส`,
        inline: false
      }
    );

  return i.update({
    embeds: [embed],
    components: [row]
  });
}

/* ================================================= */
/* ================= เพิ่มเคส ====================== */
/* ================================================= */

if (
  i.isButton() &&
  i.customId.startsWith('case_add_')
) {

  const officerId =
    i.customId.replace(
      'case_add_',
      ''
    );

  const menu =
    new StringSelectMenuBuilder()
      .setCustomId(
        `case_add_type_${officerId}`
      )
      .setPlaceholder(
        'เลือกประเภทเคส'
      )
      .addOptions([
        {
          label: 'คดีปกติ',
          value: 'normal',
          emoji: '📁'
        },
        {
          label: 'Take2',
          value: 'take2',
          emoji: '✌️'
        },
        {
          label: 'ส้ม-แดง',
          value: 'orange_red',
          emoji: '🔴'
        },
        {
          label: 'งัดร้าน',
          value: 'store',
          emoji: '🏪'
        }
      ]);

  return i.reply({
    content:
      `➕ เพิ่มเคสให้ <@${officerId}>`,
    components: [
      new ActionRowBuilder()
        .addComponents(menu)
    ],
    ephemeral: true
  });
}

if (
  i.isStringSelectMenu() &&
  i.customId.startsWith(
    'case_add_type_'
  )
) {

  const officerId =
    i.customId.replace(
      'case_add_type_',
      ''
    );

  const caseType =
    i.values[0];

  const modal =
    new ModalBuilder()
      .setCustomId(
        `case_add_modal_${officerId}_${caseType}`
      )
      .setTitle('เพิ่มเคส');

  modal.addComponents(

    new ActionRowBuilder()
      .addComponents(
        new TextInputBuilder()
          .setCustomId('amount')
          .setLabel('จำนวน')
          .setStyle(
            TextInputStyle.Short
          )
          .setRequired(true)
      ),

    new ActionRowBuilder()
      .addComponents(
        new TextInputBuilder()
          .setCustomId('reason')
          .setLabel('เหตุผล')
          .setStyle(
            TextInputStyle.Paragraph
          )
          .setRequired(true)
      )
  );

  return i.showModal(modal);
}

if (
  i.isModalSubmit() &&
  i.customId.startsWith(
    'case_add_modal_'
  )
) {

  await i.deferReply({
    ephemeral: true
  });

  const parts =
    i.customId.split('_');

  const officerId =
    parts[3];

  const caseType =
    parts.slice(4).join('_');

  const amount =
    parseInt(
      i.fields.getTextInputValue(
        'amount'
      )
    );

  const reason =
    i.fields.getTextInputValue(
      'reason'
    );

  if (
    isNaN(amount) ||
    amount < 1
  ) {
    return i.editReply({
      content:
        '❌ จำนวนไม่ถูกต้อง'
    });
  }

  const cases =
    loadCases();

  for (
    let x = 0;
    x < amount;
    x++
  ) {
    cases.push({
      id: Date.now() + x,
      officer: officerId,
      type: caseType,
      helpers: [],
      createdAt:
        new Date().toISOString(),
      imageUrl: null,
      logMessageId: null
    });
  }

  saveCases(cases);

const logChannel =
  client.channels.cache.get(
    CASE_EDIT_LOG_CHANNEL
  );

if (logChannel) {

  await logChannel.send({
    embeds: [
      new EmbedBuilder()
        .setColor('Red')
        .setTitle('➖ ลดเคส')
        .addFields(
          {
            name: 'ผู้แก้ไข',
            value: `<@${i.user.id}>`
          },
          {
            name: 'เจ้าหน้าที่',
            value: `<@${officerId}>`
          },
          {
            name: 'ประเภท',
            value: caseType
          },
          {
            name: 'จำนวน',
            value: String(amount)
          },
          {
            name: 'เหตุผล',
            value: reason
          }
        )
        .setTimestamp()
    ]
  });

}

return i.editReply({
  content:
    `✅ ลด ${amount} เคส (${caseType}) ของ <@${officerId}> สำเร็จ`
});
}

/* ================================================= */
/* ================= ลดเคส ========================= */
/* ================================================= */

if (
  i.isButton() &&
  i.customId.startsWith(
    'case_remove_'
  )
) {

  const officerId =
    i.customId.replace(
      'case_remove_',
      ''
    );

  const menu =
    new StringSelectMenuBuilder()
      .setCustomId(
        `case_remove_type_${officerId}`
      )
      .setPlaceholder(
        'เลือกประเภทเคส'
      )
      .addOptions([
        {
          label: 'คดีปกติ',
          value: 'normal',
          emoji: '📁'
        },
        {
          label: 'Take2',
          value: 'take2',
          emoji: '✌️'
        },
        {
          label: 'ส้ม-แดง',
          value: 'orange_red',
          emoji: '🔴'
        },
        {
          label: 'งัดร้าน',
          value: 'store',
          emoji: '🏪'
        }
      ]);

  return i.reply({
    content:
      `➖ ลดเคสของ <@${officerId}>`,
    components: [
      new ActionRowBuilder()
        .addComponents(menu)
    ],
    ephemeral: true
  });
}

if (
  i.isStringSelectMenu() &&
  i.customId.startsWith(
    'case_remove_type_'
  )
) {

  const officerId =
    i.customId.replace(
      'case_remove_type_',
      ''
    );

  const caseType =
    i.values[0];

  const modal =
    new ModalBuilder()
      .setCustomId(
        `case_remove_modal_${officerId}_${caseType}`
      )
      .setTitle('ลดเคส');

  modal.addComponents(

    new ActionRowBuilder()
      .addComponents(
        new TextInputBuilder()
          .setCustomId('amount')
          .setLabel('จำนวน')
          .setStyle(
            TextInputStyle.Short
          )
          .setRequired(true)
      ),

    new ActionRowBuilder()
      .addComponents(
        new TextInputBuilder()
          .setCustomId('reason')
          .setLabel('เหตุผล')
          .setStyle(
            TextInputStyle.Paragraph
          )
          .setRequired(true)
      )
  );

  return i.showModal(modal);
}

if (
  i.isModalSubmit() &&
  i.customId.startsWith(
    'case_remove_modal_'
  )
) {

  await i.deferReply({
    ephemeral: true
  });

  const parts =
    i.customId.split('_');

  const officerId =
    parts[3];

  const caseType =
    parts.slice(4).join('_');

  const amount =
    parseInt(
      i.fields.getTextInputValue(
        'amount'
      )
    );

  const reason =
    i.fields.getTextInputValue(
      'reason'
    );

  let cases =
    loadCases();

  const targetCases =
    cases
      .filter(
        c =>
          c.officer === officerId &&
          c.type === caseType
      )
      .sort(
        (a, b) =>
          new Date(
            b.createdAt
          ) -
          new Date(
            a.createdAt
          )
      );

  if (
    targetCases.length < amount
  ) {
    return i.editReply({
      content:
        `❌ มีเคสประเภทนี้เพียง ${targetCases.length} เคส`
    });
  }

  const deleteIds =
    targetCases
      .slice(0, amount)
      .map(c => c.id);

  cases = cases.filter(
    c =>
      !deleteIds.includes(
        c.id
      )
  );

  saveCases(cases);
  const logChannel =
  client.channels.cache.get(
    CASE_EDIT_LOG_CHANNEL
  );

if (logChannel) {
  await logChannel.send({
    embeds: [
      new EmbedBuilder()
        .setColor('Red')
        .setTitle('➖ ลดเคส')
        .addFields(
          {
            name: 'ผู้แก้ไข',
            value: `<@${i.user.id}>`
          },
          {
            name: 'เจ้าหน้าที่',
            value: `<@${officerId}>`
          },
          {
            name: 'ประเภท',
            value: caseType
          },
          {
            name: 'จำนวน',
            value: String(amount)
          },
          {
            name: 'เหตุผล',
            value: reason
          }
        )
        .setTimestamp()
    ]
  });
}

  return i.editReply({
    content:
      `✅ ลด ${amount} เคส (${caseType}) ของ <@${officerId}> สำเร็จ`
  });
}
/* ================================================= */
/* ================= ลบทั้งหมด ===================== */
/* ================================================= */

if (
  i.isButton() &&
  i.customId.startsWith('case_deleteall_')
) {

  const officerId =
    i.customId.replace(
      'case_deleteall_',
      ''
    );

  const row =
    new ActionRowBuilder().addComponents(

      new ButtonBuilder()
        .setCustomId(
          `case_confirm_deleteall_${officerId}`
        )
        .setLabel('✅ ยืนยันลบทั้งหมด')
        .setStyle(ButtonStyle.Danger),

      new ButtonBuilder()
        .setCustomId('case_cancel_delete')
        .setLabel('❌ ยกเลิก')
        .setStyle(ButtonStyle.Secondary)
    );

  return i.reply({
    content:
      `⚠️ คุณกำลังจะลบเคสทั้งหมดของ <@${officerId}>`,
    components: [row],
    ephemeral: true
  });
}
if (
  i.isButton() &&
  i.customId === 'case_cancel_delete'
) {

  return i.update({
    content: '❌ ยกเลิกการลบแล้ว',
    components: []
  });
}
if (
  i.isButton() &&
  i.customId.startsWith(
    'case_confirm_deleteall_'
  )
) {

  const officerId =
    i.customId.replace(
      'case_confirm_deleteall_',
      ''
    );

  let cases = loadCases();

  const deletedCount =
    cases.filter(
      c => c.officer === officerId
    ).length;

  cases = cases.filter(
    c => c.officer !== officerId
  );

  saveCases(cases);

  const logChannel =
    client.channels.cache.get(
      CASE_EDIT_LOG_CHANNEL
    );

  if (logChannel) {

    const embed =
      new EmbedBuilder()
        .setColor('Red')
        .setTitle('🗑️ ลบเคสทั้งหมด')
        .addFields(
          {
            name: 'ผู้ดำเนินการ',
            value: `<@${i.user.id}>`
          },
          {
            name: 'เจ้าหน้าที่',
            value: `<@${officerId}>`
          },
          {
            name: 'จำนวนที่ลบ',
            value: `${deletedCount} เคส`
          }
        )
        .setTimestamp();

    await logChannel.send({
      embeds: [embed]
    });
  }

  return i.update({
    content:
      `✅ ลบเคสทั้งหมดของ <@${officerId}> จำนวน ${deletedCount} เคสเรียบร้อยแล้ว`,
    components: []
  });
}
/* ===== เช็คเคสตัวเอง ===== */
if (i.customId === 'check_my_case') {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('mycase_this_week')
      .setLabel('📆 สัปดาห์นี้ (อาทิตย์ - เสาร์)')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId('mycase_between_dates')
      .setLabel('🗓️ เช็คเคสระหว่างช่วงเวลา')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId('mycase_all')
      .setLabel('📂 เช็คทั้งหมดของตัวเอง')
      .setStyle(ButtonStyle.Secondary)
  );

  return safeReply(i, {
    content: 'กรุณาเลือกรูปแบบการเช็คเคส:',
    components: [row],
    ephemeral: true
  });
  
}
/* ===== สัปดาห์นี้ ===== */
if (i.customId === 'mycase_this_week') {
  await i.deferReply({ ephemeral: true });

  const { start, end } = getThisWeekRange();

  const formatThaiDate = (d) =>
    d.toLocaleDateString('th-TH', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    });

  const rangeText = `${formatThaiDate(start)} ถึง ${formatThaiDate(end)}`;

  const cases = loadCases();

  const myCases = cases.filter(c => {
    const isOfficer = c.officer === i.user.id;
    const isHelper = c.helpers?.includes(i.user.id);
    if (!isOfficer && !isHelper) return false;
    if (!c.createdAt) return false;

  const caseDate = new Date(c.createdAt);
  return caseDate >= start && caseDate <= end;
  });

  const count = {
    normal: { officer: 0, helper: 0 },
    take2: { officer: 0, helper: 0 },
    orange_red: { officer: 0, helper: 0 },
    store: { officer: 0, helper: 0 }
  };

  for (const c of myCases) {
    if (!count[c.type]) continue;
    if (c.officer === i.user.id) count[c.type].officer++;
    if (c.helpers?.includes(i.user.id)) count[c.type].helper++;
  }

  const embed = new EmbedBuilder()
    .setColor(0x2ecc71)
    .setAuthor({
      name: `📊 สรุปเคสของ ${i.user.username}`,
      iconURL: i.user.displayAvatarURL()
    })
    .setThumbnail(i.user.displayAvatarURL())
    .setDescription(`📅 **ช่วงเวลา:** ${rangeText}`)
    .addFields(
      {
        name: '📁 คดีปกติ',
        value:
          `ลงเอง: ${count.normal.officer}\n` +
          `ถูกแท็ก: ${count.normal.helper}\n` +
          `**รวม: ${count.normal.officer + count.normal.helper}**`,
        inline: true
      },
      {
        name: '✌️ Take2',
        value:
          `ลงเอง: ${count.take2.officer}\n` +
          `ถูกแท็ก: ${count.take2.helper}\n` +
          `**รวม: ${count.take2.officer + count.take2.helper}**`,
        inline: true
      },
      {
        name: '🔴 ส้ม-แดง',
        value:
          `ลงเอง: ${count.orange_red.officer}\n` +
          `ถูกแท็ก: ${count.orange_red.helper}\n` +
          `**รวม: ${count.orange_red.officer + count.orange_red.helper}**`,
        inline: true
      },
      {
        name: '🏪 งัดร้าน',
        value:
          `ลงเอง: ${count.store.officer}\n` +
          `ถูกแท็ก: ${count.store.helper}\n` +
          `**รวม: ${count.store.officer + count.store.helper}**`,
        inline: true
      },
      {
        name: '📊 รวมทั้งหมด',
        value: `**${myCases.length} เคส**`,
        inline: false
      }
    )
    .setFooter({ text: 'Bot Police • สรุปสัปดาห์อัตโนมัติ' })
    .setTimestamp();

  return i.editReply({ embeds: [embed] });
}
/* ===== เปิดฟอร์มเลือกช่วงเวลา ===== */
if (i.customId === 'mycase_between_dates') {
  const modal = new ModalBuilder()
    .setCustomId('mycase_between_dates_modal')
    .setTitle('เช็คเคสระหว่างช่วงเวลา');

  const startInput = new TextInputBuilder()
    .setCustomId('start_date')
    .setLabel('วันเริ่มต้น (YYYY-MM-DD)')
    .setStyle(TextInputStyle.Short)
    .setPlaceholder('2026-06-01')
    .setRequired(true);

  const endInput = new TextInputBuilder()
    .setCustomId('end_date')
    .setLabel('วันสิ้นสุด (YYYY-MM-DD)')
    .setStyle(TextInputStyle.Short)
    .setPlaceholder('2026-06-30')
    .setRequired(true);

  modal.addComponents(
    new ActionRowBuilder().addComponents(startInput),
    new ActionRowBuilder().addComponents(endInput)
  );

  return i.showModal(modal);
}
/* ===== เช็คเคสระหว่างช่วงเวลา ===== */
if (i.isModalSubmit() && i.customId === 'mycase_between_dates_modal') {
  await i.deferReply({ ephemeral: true });

  const startDateStr = i.fields.getTextInputValue('start_date').trim();
  const endDateStr = i.fields.getTextInputValue('end_date').trim();

  const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

  if (!dateRegex.test(startDateStr) || !dateRegex.test(endDateStr)) {
    return i.editReply({
      content: 'รูปแบบวันที่ไม่ถูกต้อง กรุณากรอกเป็น YYYY-MM-DD เช่น 2026-06-01'
    });
  }

  const start = new Date(`${startDateStr}T00:00:00`);
  const end = new Date(`${endDateStr}T23:59:59.999`);

  if (isNaN(start.getTime()) || isNaN(end.getTime())) {
    return i.editReply({
      content: 'ไม่สามารถอ่านค่าวันที่ได้ กรุณาตรวจสอบอีกครั้ง'
    });
  }

  if (start > end) {
    return i.editReply({
      content: 'วันเริ่มต้นต้องไม่มากกว่าวันสิ้นสุด'
    });
  }

  const formatThaiDate = (d) =>
    d.toLocaleDateString('th-TH', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    });

  const rangeText = `${formatThaiDate(start)} ถึง ${formatThaiDate(end)}`;

  const cases = loadCases();

  const myCases = cases.filter(c => {
    const isOfficer = c.officer === i.user.id;
    const isHelper = c.helpers?.includes(i.user.id);

    if (!isOfficer && !isHelper) return false;
    if (!c.createdAt) return false;

    const caseDate = new Date(c.createdAt);
    if (isNaN(caseDate.getTime())) return false;

    return caseDate >= start && caseDate <= end;
  });

  const count = {
    normal: { officer: 0, helper: 0 },
    take2: { officer: 0, helper: 0 },
    orange_red: { officer: 0, helper: 0 },
    store: { officer: 0, helper: 0 }
  };

  for (const c of myCases) {
    if (!count[c.type]) continue;
    if (c.officer === i.user.id) count[c.type].officer++;
    if (c.helpers?.includes(i.user.id)) count[c.type].helper++;
  }

  const embed = new EmbedBuilder()
    .setColor(0x3498db)
    .setAuthor({
      name: `📊 สรุปเคสของ ${i.user.username}`,
      iconURL: i.user.displayAvatarURL()
    })
    .setThumbnail(i.user.displayAvatarURL())
    .setDescription(`📅 **ช่วงเวลา:** ${rangeText}`)
    .addFields(
      {
        name: '📁 คดีปกติ',
        value:
          `ลงเอง: ${count.normal.officer}\n` +
          `ถูกแท็ก: ${count.normal.helper}\n` +
          `**รวม: ${count.normal.officer + count.normal.helper}**`,
        inline: true
      },
      {
        name: '✌️ Take2',
        value:
          `ลงเอง: ${count.take2.officer}\n` +
          `ถูกแท็ก: ${count.take2.helper}\n` +
          `**รวม: ${count.take2.officer + count.take2.helper}**`,
        inline: true
      },
      {
        name: '🔴 ส้ม-แดง',
        value:
          `ลงเอง: ${count.orange_red.officer}\n` +
          `ถูกแท็ก: ${count.orange_red.helper}\n` +
          `**รวม: ${count.orange_red.officer + count.orange_red.helper}**`,
        inline: true
      },
      {
        name: '🏪 งัดร้าน',
        value:
          `ลงเอง: ${count.store.officer}\n` +
          `ถูกแท็ก: ${count.store.helper}\n` +
          `**รวม: ${count.store.officer + count.store.helper}**`,
        inline: true
      },
      {
        name: '📊 รวมทั้งหมด',
        value: `**${myCases.length} เคส**`,
        inline: false
      }
    )
    .setFooter({ text: 'Bot Police • สรุปตามช่วงเวลาที่เลือก' })
    .setTimestamp();

  return i.editReply({ embeds: [embed] });
}

/* ===== เช็คทั้งหมด ===== */
if (i.customId === 'mycase_all') {
  await i.deferReply({ ephemeral: true });

  const cases = loadCases();

  const myCases = cases.filter(c => {
    const isOfficer = c.officer === i.user.id;
    const isHelper = c.helpers?.includes(i.user.id);
    if (!isOfficer && !isHelper) return false;
    if (!c.createdAt) return false;
    return true; // ไม่กรองวัน
  });

  const count = {
    normal: { officer: 0, helper: 0 },
    take2: { officer: 0, helper: 0 },
    orange_red: { officer: 0, helper: 0 },
    store: { officer: 0, helper: 0 }
  };

  for (const c of myCases) {
    if (!count[c.type]) continue;
    if (c.officer === i.user.id) count[c.type].officer++;
    if (c.helpers?.includes(i.user.id)) count[c.type].helper++;
  }

  const embed = new EmbedBuilder()
    .setColor(0x3498db)
    .setAuthor({
      name: `📊 สรุปเคสทั้งหมดของ ${i.user.username}`,
      iconURL: i.user.displayAvatarURL()
    })
    .setThumbnail(i.user.displayAvatarURL())
    .setDescription(`📂 **ช่วงเวลา:** ทั้งหมด`)
    .addFields(
      {
        name: '📁 คดีปกติ',
        value:
          `ลงเอง: ${count.normal.officer}\n` +
          `ถูกแท็ก: ${count.normal.helper}\n` +
          `**รวม: ${count.normal.officer + count.normal.helper}**`,
        inline: true
      },
      {
        name: '✌️ Take2',
        value:
          `ลงเอง: ${count.take2.officer}\n` +
          `ถูกแท็ก: ${count.take2.helper}\n` +
          `**รวม: ${count.take2.officer + count.take2.helper}**`,
        inline: true
      },
      {
        name: '🔴 ส้ม-แดง',
        value:
          `ลงเอง: ${count.orange_red.officer}\n` +
          `ถูกแท็ก: ${count.orange_red.helper}\n` +
          `**รวม: ${count.orange_red.officer + count.orange_red.helper}**`,
        inline: true
      },
      {
        name: '🏪 งัดร้าน',
        value:
          `ลงเอง: ${count.store.officer}\n` +
          `ถูกแท็ก: ${count.store.helper}\n` +
          `**รวม: ${count.store.officer + count.store.helper}**`,
        inline: true
      },
      {
        name: '📊 รวมทั้งหมด',
        value: `**${myCases.length} เคส**`,
        inline: false
      }
    )
    .setFooter({ text: 'Bot Police • สรุปเคสทั้งหมดอัตโนมัติ' })
    .setTimestamp();

  return i.editReply({ embeds: [embed] });
}

    /* ===== ADD HELPER BUTTON ===== */
if (interaction.isButton() && interaction.customId === 'add_helper') {
  const modal = new ModalBuilder()
    .setCustomId('add_helper_modal')
    .setTitle('ขอเพิ่มชื่อตัวเองในเคส');

  const input = new TextInputBuilder()
    .setCustomId('case_link')
    .setLabel('ลิงก์ข้อความบันทึกคดี')
    .setStyle(TextInputStyle.Short)
    .setRequired(true);

  modal.addComponents(
    new ActionRowBuilder().addComponents(input)
  );

  return interaction.showModal(modal);
}
/* ===== ADD HELPER MODAL SUBMIT ===== */
if (interaction.isModalSubmit() && interaction.customId === 'add_helper_modal') {
  const link = interaction.fields.getTextInputValue('case_link');

  const match = link.match(
    /https?:\/\/(?:canary\.|ptb\.)?discord\.com\/channels\/\d+\/\d+\/(\d+)/
  );

  if (!match) {
    return interaction.reply({
      content: '❌ ลิงก์ไม่ถูกต้อง',
      ephemeral: true
    });
  }

  const messageId = match[1];
  const cases = loadCases();
  const targetCase = cases.find(c => c.logMessageId === messageId);

  if (!targetCase) {
    return interaction.reply({
      content: '❌ ไม่พบคดีนี้ในระบบ',
      ephemeral: true
    });
  }

  const approveChannel =
    interaction.guild.channels.cache.get(APPROVE_CHANNEL_ID);

  if (!approveChannel) {
    return interaction.reply({
      content: '❌ ไม่พบห้องอนุมัติ',
      ephemeral: true
    });
  }

  const embed = new EmbedBuilder()
    .setColor(0x3498db)
    .setTitle('📣 คำขอเพิ่มชื่อในคดี')
    .addFields(
      { name: '👮 คนลงคดี', value: `<@${targetCase.officer}>` },
      { name: '🙋 ผู้ขอเพิ่มชื่อ', value: `<@${interaction.user.id}>` },
      { name: '🔗 ลิงก์คดี', value: link },
      { name: '🆔 Case ID', value: String(targetCase.id) }
    );

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`approve_add_${targetCase.id}_${interaction.user.id}`)
      .setLabel('อนุมัติ')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`reject_add_${targetCase.id}_${interaction.user.id}`)
      .setLabel('ปฏิเสธ')
      .setStyle(ButtonStyle.Danger)
  );

  await approveChannel.send({ embeds: [embed], components: [row] });

  return interaction.reply({
    content: '📨 ส่งคำขอเพิ่มชื่อเรียบร้อยแล้ว',
    ephemeral: true
  });
}
if (
  interaction.isButton() &&
  interaction.customId.startsWith('approve_add_')
) {
  await interaction.deferReply({ ephemeral: true });

  const [, , caseId, userId] = interaction.customId.split('_');

  const cases = loadCases();
  const targetCase = cases.find(c => String(c.id) === caseId);

  if (!targetCase) {
    return interaction.editReply('❌ ไม่พบคดีนี้');
  }

  /* ===== ADD HELPER ===== */
  targetCase.helpers ??= [];
  if (!targetCase.helpers.includes(userId)) {
    targetCase.helpers.push(userId);
  }
  saveCases(cases);

 /* ===== UPDATE CASE LOG EMBED ===== */
const logChannel = await interaction.guild.channels.fetch(LOG_CHANNEL_ID);
const logMessage = await logChannel.messages.fetch(targetCase.logMessageId);

// ดึง embed เดิม
const embed = EmbedBuilder.from(logMessage.embeds[0]);

let desc = embed.data.description || '';

// แปลงรายชื่อผู้ช่วยจากเคสจริง
const helpersText =
  targetCase.helpers.length > 0
    ? targetCase.helpers.map(id => `<@${id}>`).join('\n')
    : 'ไม่มี';

// แทนที่เฉพาะส่วน 🛠 ผู้ช่วย
desc = desc.replace(
  /🛠 ผู้ช่วย[\s\S]*?\n\n/,
  `🛠 ผู้ช่วย\n${helpersText}\n\n`
);

embed
  .setDescription(desc)
  .setFooter({
    text: `อัปเดตผู้ช่วยโดย ${interaction.user.username}`
  });

// แก้ embed ใน log
await logMessage.edit({ embeds: [embed] });

  /* ===== HISTORY LOG ===== */
  const historyEmbed = new EmbedBuilder()
    .setColor(0x57f287)
    .setTitle('✅ อนุมัติเพิ่มชื่อในคดี')
    .addFields(
      { name: '👤 ผู้ถูกเพิ่ม', value: `<@${userId}>`, inline: true },
      { name: '👮 เจ้าของคดี', value: `<@${targetCase.officer}>`, inline: true },
      { name: '📝 อนุมัติโดย', value: `<@${interaction.user.id}>` }
    )
    .setTimestamp();

  await logMessage.reply({ embeds: [historyEmbed] });

  /* ===== LOCK BUTTON ===== */
  await interaction.message.edit({
    components: []
  });

  return interaction.editReply('✅ เพิ่มชื่อและอัปเดตคดีเรียบร้อย');
}

/* ===== REJECT ADD HELPER ===== */
if (
  interaction.isButton() &&
  interaction.customId.startsWith('reject_add_')
) {
  await interaction.deferReply({ ephemeral: true });

  await interaction.message.edit({
    components: [],
    embeds: interaction.message.embeds.map(e =>
      EmbedBuilder.from(e).setFooter({
        text: `❌ ปฏิเสธโดย ${interaction.user.username}`
      })
    )
  });

  return interaction.editReply('❌ ปฏิเสธคำขอแล้ว');
}
/* ===== EDIT CASE MODAL SUBMIT ===== */
if (interaction.isButton() && interaction.customId === 'edit_case') {
  const modal = new ModalBuilder()
    .setCustomId('edit_case_modal')
    .setTitle('ขอแก้ไขคดี');

  const input = new TextInputBuilder()
    .setCustomId('case_link')
    .setLabel('ลิงก์ข้อความบันทึกคดี')
    .setStyle(TextInputStyle.Short)
    .setRequired(true);

  modal.addComponents(
    new ActionRowBuilder().addComponents(input)
  );

  return interaction.showModal(modal);
}
if (interaction.isModalSubmit() && interaction.customId === 'edit_case_modal') {
  const link = interaction.fields.getTextInputValue('case_link');

  const match = link.match(
    /discord\.com\/channels\/\d+\/\d+\/(\d+)/
  );
  if (!match) {
    return interaction.reply({ content: '❌ ลิงก์ไม่ถูกต้อง', ephemeral: true });
  }

  const messageId = match[1];
  const cases = loadCases();
  const targetCase = cases.find(c => c.logMessageId === messageId);

  if (!targetCase) {
    return interaction.reply({ content: '❌ ไม่พบคดีนี้', ephemeral: true });
  }

  targetCase.editRequester = interaction.user.id;
  saveCases(cases);

  const select = new UserSelectMenuBuilder()
    .setCustomId(`edit_case_select_${targetCase.id}`)
    .setMinValues(1)
    .setMaxValues(10);

  return interaction.reply({
    content: '🛠 เลือกผู้ช่วยใหม่',
    components: [new ActionRowBuilder().addComponents(select)],
    ephemeral: true
  });
}
if (
  interaction.isUserSelectMenu() &&
  interaction.customId.startsWith('edit_case_select_')
) {
  const caseId = interaction.customId.split('_').pop();
  const cases = loadCases();
  const targetCase = cases.find(c => String(c.id) === caseId);

  if (!targetCase) {
    return interaction.reply({ content: '❌ ไม่พบคดี', ephemeral: true });
  }

  targetCase.pendingEdit = {
    helpers: interaction.values,
    requester: interaction.user.id
  };
  saveCases(cases);

  const approveChannel =
    interaction.guild.channels.cache.get(APPROVE_CHANNEL_ID);

  const embed = new EmbedBuilder()
    .setColor(0xf1c40f)
    .setTitle('✏️ ขอแก้ไขคดี')
    .addFields(
      { name: '👮 คนลงคดี', value: `<@${targetCase.officer}>` },
      { name: '🙋 ผู้ขอแก้ไข', value: `<@${interaction.user.id}>` },
      {
        name: '🛠 ผู้ช่วยใหม่',
        value: interaction.values.map(id => `<@${id}>`).join(', ')
      }
    );

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`approve_edit_${targetCase.id}`)
      .setLabel('อนุมัติ')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`reject_edit_${targetCase.id}`)
      .setLabel('ปฏิเสธ')
      .setStyle(ButtonStyle.Danger)
  );

  await approveChannel.send({ embeds: [embed], components: [row] });

  return interaction.update({
    content: '📨 ส่งคำขอแก้ไขเรียบร้อย',
    components: []
  });
}
if (
  interaction.isButton() &&
  interaction.customId.startsWith('approve_edit_')
) {
  if (!interaction.member.roles.cache.has(CASE_LEADER_ROLE_ID)) {
    return interaction.reply({ content: '❌ เฉพาะหัวหน้าคดี', ephemeral: true });
  }

  const caseId = interaction.customId.split('_').pop();
  const cases = loadCases();
  const targetCase = cases.find(c => String(c.id) === caseId);

  if (!targetCase?.pendingEdit) {
    return interaction.reply({ content: '❌ ไม่มีคำขอแก้ไข', ephemeral: true });
  }

  /* APPLY EDIT */
  targetCase.helpers = targetCase.pendingEdit.helpers;
  delete targetCase.pendingEdit;
  delete targetCase.editRequester;
  saveCases(cases);

  /* UPDATE LOG */
  const logChannel =
    await interaction.guild.channels.fetch(LOG_CHANNEL_ID);
  const logMessage =
    await logChannel.messages.fetch(targetCase.logMessageId);

  const helpersText =
    targetCase.helpers.length
      ? targetCase.helpers.map(id => `<@${id}>`).join(', ')
      : 'ไม่มี';

  const updatedEmbed = EmbedBuilder.from(logMessage.embeds[0])
    .spliceFields(2, 1, {
      name: '🛠 ผู้ช่วยเหลือ',
      value: helpersText
    })
    .setFooter({ text: 'แก้ไขคดีแล้ว' });

  await logMessage.edit({ embeds: [updatedEmbed] });
  await interaction.message.edit({ components: [] });

  return interaction.reply({
    content: '✅ อนุมัติและแก้ไขคดีเรียบร้อย',
    ephemeral: true
  });
}

/* ===== เช็คเคสรายบุคคล (เจ้าหน้าที่) ===== */
if (i.isButton() && i.customId === 'check_user_personal') {
  await i.deferReply({ ephemeral: true });

  const member = await i.guild.members.fetch(i.user.id);

  const isHead = member.roles.cache.has(HEAD_ROLE_ID);

  if (!isHead) {
    return i.editReply('❌ ฟังก์ชันนี้สำหรับหัวหน้าเท่านั้น');
  }

  const row = new ActionRowBuilder().addComponents(
    new UserSelectMenuBuilder()
      .setCustomId('select_user_to_check')
      .setPlaceholder('👤 เลือกเจ้าหน้าที่ที่ต้องการเช็คเคส')
      .setMinValues(1)
      .setMaxValues(1)
  );

  return i.editReply({
    content: '📂 กรุณาเลือกเจ้าหน้าที่ที่ต้องการเช็คเคส',
    components: [row]
  });
}
/* ===== เมื่อเลือกเจ้าหน้าที่ ===== */
if (i.isUserSelectMenu() && i.customId === 'select_user_to_check') {
  await i.deferReply({ ephemeral: true });

  const targetUserId = i.values[0];

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`check_user_week_${targetUserId}`)
      .setLabel('📅 สัปดาห์นี้')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`check_user_between_${targetUserId}`)
      .setLabel('🗓️ เช็คเคสระหว่างช่วงเวลา')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`check_user_all_${targetUserId}`)
      .setLabel('📂 ทั้งหมด')
      .setStyle(ButtonStyle.Secondary)
  );

  return i.editReply({
    content: '📊 กรุณาเลือกช่วงเวลาที่ต้องการเช็ค',
    components: [row]
  });
}
/* ===== เปิด Modal เช็คเคสรายบุคคลตามช่วงเวลา ===== */
if (
  i.isButton() &&
  i.customId.startsWith('check_user_between_')
) {
  const targetUserId =
    i.customId.replace(
      'check_user_between_',
      ''
    );

  const modal = new ModalBuilder()
    .setCustomId(
      `check_user_between_modal_${targetUserId}`
    )
    .setTitle('เช็คเคสตามช่วงเวลา');

  modal.addComponents(
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('start_date')
        .setLabel('วันเริ่มต้น (YYYY-MM-DD)')
        .setStyle(TextInputStyle.Short)
        .setPlaceholder('2025-01-01')
        .setRequired(true)
    ),

    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('end_date')
        .setLabel('วันสิ้นสุด (YYYY-MM-DD)')
        .setStyle(TextInputStyle.Short)
        .setPlaceholder('2025-01-31')
        .setRequired(true)
    )
  );

  return i.showModal(modal);
}
/* ===== เช็คเคสรายบุคคลตามช่วงเวลา ===== */
if (
  i.isModalSubmit() &&
  i.customId.startsWith(
    'check_user_between_modal_'
  )
) {

  await i.deferReply({
    ephemeral: true
  });

  const targetUserId =
    i.customId.replace(
      'check_user_between_modal_',
      ''
    );

  const startDateStr =
    i.fields.getTextInputValue(
      'start_date'
    );

  const endDateStr =
    i.fields.getTextInputValue(
      'end_date'
    );

  const start =
    new Date(
      `${startDateStr}T00:00:00`
    );

  const end =
    new Date(
      `${endDateStr}T23:59:59.999`
    );

  if (
    isNaN(start.getTime()) ||
    isNaN(end.getTime())
  ) {
    return i.editReply({
      content: '❌ วันที่ไม่ถูกต้อง'
    });
  }

  if (start > end) {
    return i.editReply({
      content:
        '❌ วันเริ่มต้นต้องน้อยกว่าวันสิ้นสุด'
    });
  }

  const cases = loadCases();

  let userCases =
    cases.filter(c => {

      const isOfficer =
        c.officer === targetUserId;

      const isHelper =
        c.helpers?.includes(
          targetUserId
        );

      if (
        !isOfficer &&
        !isHelper
      ) return false;

      if (!c.createdAt)
        return false;

      const caseDate =
        new Date(c.createdAt);

      return (
        caseDate >= start &&
        caseDate <= end
      );
    });

  const count = {
    normal: {
      officer: 0,
      helper: 0
    },
    take2: {
      officer: 0,
      helper: 0
    },
    orange_red: {
      officer: 0,
      helper: 0
    },
    store: {
      officer: 0,
      helper: 0
    }
  };

  for (const c of userCases) {

    if (!count[c.type])
      continue;

    if (
      c.officer ===
      targetUserId
    ) {
      count[c.type]
        .officer++;
    }

    if (
      c.helpers?.includes(
        targetUserId
      )
    ) {
      count[c.type]
        .helper++;
    }
  }

  const member =
    await i.guild.members.fetch(
      targetUserId
    );

  const embed =
    new EmbedBuilder()
      .setColor(0x3498db)
      .setAuthor({
        name:
          `📊 สรุปเคสของ ${member.user.username}`,
        iconURL:
          member.user.displayAvatarURL()
      })
      .setDescription(
        `📅 ${startDateStr} ถึง ${endDateStr}`
      )
      .addFields(
        {
          name: '📁 คดีปกติ',
          value:
            `ลงเอง: ${count.normal.officer}\n` +
            `ถูกแท็ก: ${count.normal.helper}\n` +
            `รวม: ${count.normal.officer + count.normal.helper}`,
          inline: true
        },
        {
          name: '✌️ Take2',
          value:
            `ลงเอง: ${count.take2.officer}\n` +
            `ถูกแท็ก: ${count.take2.helper}\n` +
            `รวม: ${count.take2.officer + count.take2.helper}`,
          inline: true
        },
        {
          name: '🔴 ส้ม-แดง',
          value:
            `ลงเอง: ${count.orange_red.officer}\n` +
            `ถูกแท็ก: ${count.orange_red.helper}\n` +
            `รวม: ${count.orange_red.officer + count.orange_red.helper}`,
          inline: true
        },
        {
          name: '🏪 งัดร้าน',
          value:
            `ลงเอง: ${count.store.officer}\n` +
            `ถูกแท็ก: ${count.store.helper}\n` +
            `รวม: ${count.store.officer + count.store.helper}`,
          inline: true
        },
        {
          name: '📊 รวมทั้งหมด',
          value:
            `${userCases.length} เคส`
        }
      )
      .setTimestamp();

  return i.editReply({
    embeds: [embed]
  });
}
/* ===== กดเลือกช่วงเวลา ===== */
if (
  i.isButton() &&
  (i.customId.startsWith('check_user_week_') ||
   i.customId.startsWith('check_user_all_'))
) {
  await i.deferReply({ ephemeral: true });

  const targetUserId = i.customId.split('_').pop();
  const targetMember = await i.guild.members.fetch(targetUserId);

  const cases = loadCases();

  let userCases = cases.filter(c => {
    const isOfficer = c.officer === targetUserId;
    const isHelper = c.helpers?.includes(targetUserId);
    if (!isOfficer && !isHelper) return false;
    if (!c.createdAt) return false;
    return true;
  });

  /* ===== กรองสัปดาห์นี้ ===== */
  if (i.customId.startsWith('check_user_week_')) {
    const { start, end } = getThisWeekRange();

    userCases = userCases.filter(c => {
      const caseDate = new Date(c.createdAt);
      return caseDate >= start && caseDate <= end;
    });
  }

  const count = {
    normal: { officer: 0, helper: 0 },
    take2: { officer: 0, helper: 0 },
    orange_red: { officer: 0, helper: 0 },
    store: { officer: 0, helper: 0 }
  };

  for (const c of userCases) {
    if (!count[c.type]) continue;
    if (c.officer === targetUserId) count[c.type].officer++;
    if (c.helpers?.includes(targetUserId)) count[c.type].helper++;
  }

  const embed = new EmbedBuilder()
    .setColor(0x5865f2)
    .setAuthor({
      name: `📊 สรุปเคสของ ${targetMember.user.username}`,
      iconURL: targetMember.user.displayAvatarURL()
    })
    .setThumbnail(targetMember.user.displayAvatarURL())
    .setDescription(
      i.customId.startsWith('check_user_week_')
        ? '📅 **ช่วงเวลา:** สัปดาห์นี้'
        : '📂 **ช่วงเวลา:** ทั้งหมด'
    )
    .addFields(
      {
        name: '📁 คดีปกติ',
        value:
          `ลงเอง: ${count.normal.officer}\n` +
          `ถูกแท็ก: ${count.normal.helper}\n` +
          `**รวม: ${count.normal.officer + count.normal.helper}**`,
        inline: true
      },
      {
        name: '✌️ Take2',
        value:
          `ลงเอง: ${count.take2.officer}\n` +
          `ถูกแท็ก: ${count.take2.helper}\n` +
          `**รวม: ${count.take2.officer + count.take2.helper}**`,
        inline: true
      },
      {
        name: '🔴 ส้ม-แดง',
        value:
          `ลงเอง: ${count.orange_red.officer}\n` +
          `ถูกแท็ก: ${count.orange_red.helper}\n` +
          `**รวม: ${count.orange_red.officer + count.orange_red.helper}**`,
        inline: true
      },
      {
        name: '🏪 งัดร้าน',
        value:
          `ลงเอง: ${count.store.officer}\n` +
          `ถูกแท็ก: ${count.store.helper}\n` +
          `**รวม: ${count.store.officer + count.store.helper}**`,
        inline: true
      },
      {
        name: '📊 รวมทั้งหมด',
        value: `**${userCases.length} เคส**`,
        inline: false
      }
    )
    .setFooter({ text: 'Bot Police • สรุปเคสรายบุคคล' })
    .setTimestamp();

  return i.editReply({
    embeds: [embed],
    components: []
  });
}
// แก้ไขเคส
  } catch (err) {
    console.error('INTERACTION ERROR:', err);
    if (interaction.isRepliable()) {
  try {
    if (interaction.deferred || interaction.replied) {
      await interaction.followUp({ content: '❌ เกิดข้อผิดพลาด', ephemeral: true });
    } else {
      await interaction.editReply({ content: '❌ เกิดข้อผิดพลาด', ephemeral: true });
    }
  } catch {}
}

  }
/* ==========================
   VEHICLE IMPOUND BUTTONS
   ========================== */

if (interaction.isButton()) {

    // ยึดรถ
    if (interaction.customId === "impound_vehicle") {

        const modal = new ModalBuilder()
            .setCustomId("impound_modal")
            .setTitle("ยึดรถ");

        const plate = new TextInputBuilder()
            .setCustomId("plate")
            .setLabel("ทะเบียนรถ")
            .setStyle(TextInputStyle.Short)
            .setRequired(true);

        const reason = new TextInputBuilder()
            .setCustomId("reason")
            .setLabel("สาเหตุการยึด")
            .setStyle(TextInputStyle.Paragraph)
            .setRequired(true);

        modal.addComponents(
            new ActionRowBuilder().addComponents(plate),
            new ActionRowBuilder().addComponents(reason)
        );

        return interaction.showModal(modal);
    }

    // คืนรถ
    if (interaction.customId === "release_vehicle") {

        const modal = new ModalBuilder()
            .setCustomId("release_vehicle_modal")
            .setTitle("คืนรถ");

        const plate = new TextInputBuilder()
            .setCustomId("plate")
            .setLabel("ทะเบียนรถ")
            .setStyle(TextInputStyle.Short)
            .setRequired(true);

        modal.addComponents(
            new ActionRowBuilder().addComponents(plate)
        );

        return interaction.showModal(modal);
    }

    // ค้นหารถ
    if (interaction.customId === "search_impound") {

        const modal = new ModalBuilder()
            .setCustomId("search_impound_modal")
            .setTitle("ค้นหารถที่ถูกยึด");

        const plate = new TextInputBuilder()
            .setCustomId("plate")
            .setLabel("ทะเบียนรถ")
            .setStyle(TextInputStyle.Short)
            .setRequired(true);

        modal.addComponents(
            new ActionRowBuilder().addComponents(plate)
        );

        return interaction.showModal(modal);
    }
}

/* ==========================
   SUBMIT IMPOUND
   ========================== */

if (
    interaction.isModalSubmit() &&
    interaction.customId === "impound_modal"
) {

    const plate = interaction.fields
        .getTextInputValue("plate")
        .trim()
        .toUpperCase();

    const reason = interaction.fields
        .getTextInputValue("reason");

    const vehicles = loadImpounds();

    const existing = vehicles.find(
        v =>
            v.plate === plate &&
            v.status === "ACTIVE"
    );

    if (existing) {
        return interaction.reply({
            content: `❌ ทะเบียน ${plate} ถูกยึดอยู่แล้ว`,
            ephemeral: true
        });
    }

    const forum = await client.channels.fetch(
        IMPOUND_FORUM_ID
    );

    const thread = await forum.threads.create({
        name: `🚗 ${plate}`,
        autoArchiveDuration: 10080
    });

    vehicles.push({
        plate,
        reason,
        officer_id: interaction.user.id,
        officer_tag: interaction.user.tag,
        thread_id: thread.id,
        status: "ACTIVE",
        created_at: new Date().toISOString()
    });

    saveImpounds(vehicles);

    await thread.send({
        embeds: [
            new EmbedBuilder()
                .setColor("Orange")
                .setTitle("🚔 รายละเอียดการยึดรถ")
                .addFields(
                    {
                        name: "ทะเบียน",
                        value: plate
                    },
                    {
                        name: "สาเหตุ",
                        value: reason
                    },
                    {
                        name: "ผู้ยึด",
                        value: `<@${interaction.user.id}>`
                    },
                    {
                        name: "สถานะ",
                        value: "ACTIVE"
                    }
                )
                .setTimestamp()
        ]
    });

    const impoundLog =
        client.channels.cache.get(
            IMPOUND_LOG_CHANNEL_ID
        );

    if (impoundLog) {
        await impoundLog.send({
            embeds: [
                new EmbedBuilder()
                    .setColor("Orange")
                    .setTitle("🚔 VEHICLE IMPOUND")
                    .addFields(
                        {
                            name: "ทะเบียน",
                            value: plate
                        },
                        {
                            name: "สาเหตุ",
                            value: reason
                        },
                        {
                            name: "ผู้ยึด",
                            value: interaction.user.tag
                        }
                    )
                    .setTimestamp()
            ]
        });
    }

    return interaction.reply({
        content:
            `✅ ยึดรถ ${plate} สำเร็จ\n🧵 ${thread}`,
        ephemeral: true
    });
}

/* ==========================
   SUBMIT RELEASE
   ========================== */

if (
    interaction.isModalSubmit() &&
    interaction.customId === "release_vehicle_modal"
) {

    try {

        const plate = interaction.fields
            .getTextInputValue("plate")
            .trim()
            .toUpperCase();

        const vehicles = loadImpounds();

        const vehicle = vehicles.find(
            v =>
                v.plate === plate &&
                v.status === "ACTIVE"
        );

        if (!vehicle) {

            return interaction.reply({
                content: "❌ ไม่พบทะเบียนนี้ในระบบ",
                ephemeral: true
            });

        }

        vehicle.status = "RELEASED";
        vehicle.released_by = interaction.user.id;
        vehicle.released_tag = interaction.user.tag;
        vehicle.released_at = new Date().toISOString();

        saveImpounds(vehicles);

        // ส่งข้อความเข้า Thread ถ้ามี
        if (vehicle.thread_id) {

            const thread = await client.channels
                .fetch(vehicle.thread_id)
                .catch(() => null);

            if (thread) {

                await thread.send({
                    embeds: [
                        new EmbedBuilder()
                            .setColor("Green")
                            .setTitle("🔓 คืนรถแล้ว")
                            .addFields(
                                {
                                    name: "ทะเบียน",
                                    value: plate
                                },
                                {
                                    name: "คืนโดย",
                                    value: `<@${interaction.user.id}>`
                                }
                            )
                            .setTimestamp()
                    ]
                });

                if (thread.archivable) {
                    await thread.setArchived(true)
                        .catch(() => {});
                }

                if (thread.locked !== undefined) {
                    await thread.setLocked(true)
                        .catch(() => {});
                }

            }
        }

        // LOG คืนรถ
        const releaseLog =
            client.channels.cache.get(
                RELEASE_LOG_CHANNEL_ID
            );

        if (releaseLog) {

            await releaseLog.send({
                embeds: [
                    new EmbedBuilder()
                        .setColor("Green")
                        .setTitle("🔓 VEHICLE RELEASED")
                        .addFields(
                            {
                                name: "ทะเบียน",
                                value: plate
                            },
                            {
                                name: "คืนโดย",
                                value: interaction.user.tag
                            }
                        )
                        .setTimestamp()
                ]
            });

        }

        return interaction.reply({
            content: `✅ คืนรถ ${plate} เรียบร้อยแล้ว`,
            ephemeral: true
        });

    } catch (err) {

        console.error(
            "RELEASE VEHICLE ERROR:",
            err
        );

        if (!interaction.replied) {
            return interaction.reply({
                content:
                    "❌ เกิดข้อผิดพลาดในการคืนรถ",
                ephemeral: true
            });
        }

    }
}
/* ==========================
   SEARCH VEHICLE
   ========================== */

if (
    interaction.isModalSubmit() &&
    interaction.customId === "search_impound_modal"
) {

    const plate = interaction.fields
        .getTextInputValue("plate")
        .trim()
        .toUpperCase();

    const vehicles = loadImpounds();

    const vehicle = vehicles.find(
        v => v.plate === plate
    );

    if (!vehicle) {

        return interaction.reply({
            content: `❌ ไม่พบข้อมูลทะเบียน ${plate}`,
            ephemeral: true
        });

    }

    const embed = new EmbedBuilder()
        .setTitle("🔍 ผลการค้นหารถ")
        .setColor(
            vehicle.status === "ACTIVE"
                ? "Orange"
                : "Green"
        )
        .addFields(
            {
                name: "ทะเบียนรถ",
                value: vehicle.plate,
                inline: true
            },
            {
                name: "สถานะ",
                value: vehicle.status,
                inline: true
            },
            {
                name: "ผู้ยึด",
                value: vehicle.officer_tag || `<@${vehicle.officer_id}>`,
                inline: true
            },
            {
                name: "สาเหตุ",
                value: vehicle.reason || "-",
                inline: false
            }
        )
        .setTimestamp();

    if (vehicle.created_at) {
        embed.addFields({
            name: "วันที่ยึด",
            value: `<t:${Math.floor(
                new Date(vehicle.created_at).getTime() / 1000
            )}:F>`
        });
    }

    if (vehicle.status === "RELEASED") {

        embed.addFields(
            {
                name: "คืนโดย",
                value:
                    vehicle.released_tag ||
                    `<@${vehicle.released_by}>`
            }
        );

        if (vehicle.released_at) {
            embed.addFields({
                name: "วันที่คืน",
                value: `<t:${Math.floor(
                    new Date(vehicle.released_at).getTime() / 1000
                )}:F>`
            });
        }
    }

    return interaction.reply({
        embeds: [embed],
        ephemeral: true
    });
}

// ลงทะเบียนตำรวจ
if (interaction.customId === "register_officer") {

    const modal = new ModalBuilder()
        .setCustomId("register_officer_modal")
        .setTitle("ลงทะเบียนตำรวจ");

    const prefix = new TextInputBuilder()
        .setCustomId("prefix")
        .setLabel("เลขนำหน้า")
        .setStyle(TextInputStyle.Short)
        .setRequired(true);

    const fullname = new TextInputBuilder()
        .setCustomId("fullname")
        .setLabel("ชื่อ - นามสกุล IC")
        .setStyle(TextInputStyle.Short)
        .setRequired(true);

    const phone = new TextInputBuilder()
        .setCustomId("phone")
        .setLabel("เบอร์โทร IC")
        .setStyle(TextInputStyle.Short)
        .setRequired(true);

    const accountName = new TextInputBuilder()
        .setCustomId("account_name")
        .setLabel("ชื่อตามบัญชี")
        .setStyle(TextInputStyle.Short)
        .setRequired(true);

    const accountNumber = new TextInputBuilder()
        .setCustomId("account_number")
        .setLabel("เลขบัญชี")
        .setStyle(TextInputStyle.Short)
        .setRequired(true);

    modal.addComponents(
        new ActionRowBuilder().addComponents(prefix),
        new ActionRowBuilder().addComponents(fullname),
        new ActionRowBuilder().addComponents(phone),
        new ActionRowBuilder().addComponents(accountName),
        new ActionRowBuilder().addComponents(accountNumber)
    );

    return interaction.showModal(modal);
}
/* ==========================
   REGISTER OFFICER
   ========================== */

if (
    interaction.isModalSubmit() &&
    interaction.customId === "register_officer_modal"
) {

    try {

        const prefix =
            interaction.fields.getTextInputValue(
                "prefix"
            );

        const fullname =
            interaction.fields.getTextInputValue(
                "fullname"
            );

        const phone =
            interaction.fields.getTextInputValue(
                "phone"
            );

        const accountName =
            interaction.fields.getTextInputValue(
                "account_name"
            );

        const accountNumber =
            interaction.fields.getTextInputValue(
                "account_number"
            );

        const officers =
            loadOfficers();

        const exists =
            officers.find(
                x =>
                    x.account_number ===
                    accountNumber
            );

        if (exists) {

            return interaction.reply({
                content:
                    "❌ เลขบัญชีนี้ถูกลงทะเบียนแล้ว",
                ephemeral: true
            });

        }

        officers.push({

            prefix,
            fullname,
            phone,

            account_name:
                accountName,

            account_number:
                accountNumber,

            join_date:
                new Date()
                    .toLocaleDateString(
                        "th-TH"
                    ),

            registered_by:
                interaction.user.id,

            registered_tag:
                interaction.user.tag,

            created_at:
                new Date().toISOString()

        });

        saveOfficers(officers);

        const officerLog =
    client.channels.cache.get(
        OFFICER_LOG_CHANNEL_ID
    );

if (officerLog) {

    await officerLog.send({
        embeds: [
            new EmbedBuilder()
                .setColor("Blue")
                .setTitle("👮 ลงทะเบียนตำรวจ")
                .addFields(
                    {
                        name: "ชื่อ IC",
                        value: fullname,
                        inline: true
                    },
                    {
                        name: "เลขนำหน้า",
                        value: prefix,
                        inline: true
                    },
                    {
                        name: "เบอร์โทร",
                        value: phone,
                        inline: true
                    },
                    {
                        name: "ชื่อบัญชี",
                        value: accountName,
                        inline: true
                    },
                    {
                        name: "เลขบัญชี",
                        value: accountNumber,
                        inline: true
                    },
                    {
                        name: "ลงทะเบียนโดย",
                        value: `<@${interaction.user.id}>`,
                        inline: false
                    }
                )
                .setTimestamp()
        ]
    });

}

        return interaction.reply({
            content:
                `✅ ลงทะเบียนตำรวจ ${fullname} สำเร็จ`,
            ephemeral: true
        });

    } catch (err) {

        console.error(
            "REGISTER OFFICER ERROR:",
            err
        );

        return interaction.reply({
            content:
                "❌ เกิดข้อผิดพลาดในการบันทึกข้อมูล",
            ephemeral: true
        });

    }
}
// ตรวจข้อมูลตำรวจ
if (interaction.customId === "search_officer") {

    if (
        !interaction.member.roles.cache.has(
            COMMAND_ROLE_ID
        )
    ) {

        return interaction.reply({
            content:
                "❌ เฉพาะหัวหน้าหน่วยงานเท่านั้นที่สามารถตรวจข้อมูลตำรวจได้",
            ephemeral: true
        });

    }

    const modal = new ModalBuilder()
        .setCustomId("search_officer_modal")
        .setTitle("ตรวจข้อมูลตำรวจ");

    const search = new TextInputBuilder()
        .setCustomId("search")
        .setLabel("ชื่อ IC หรือ เลขบัญชี")
        .setStyle(TextInputStyle.Short)
        .setRequired(true);

    modal.addComponents(
        new ActionRowBuilder().addComponents(search)
    );

    return interaction.showModal(modal);
}
if (
    interaction.isModalSubmit() &&
    interaction.customId === "search_officer_modal"
) {

    if (
        !interaction.member.roles.cache.has(
            COMMAND_ROLE_ID
        )
    ) {

        return interaction.reply({
            content:
                "❌ เฉพาะหัวหน้าหน่วยงานเท่านั้น",
            ephemeral: true
        });

    }

    try {

        const search = interaction.fields
            .getTextInputValue("search")
            .trim();

        const officers = loadOfficers();

        const officer = officers.find(
            x =>
                x.fullname === search ||
                x.account_number === search
        );

        if (!officer) {

            return interaction.reply({
                content: "❌ ไม่พบข้อมูลตำรวจ",
                ephemeral: true
            });

        }

        const embed = new EmbedBuilder()
            .setColor("Blue")
            .setTitle("👮 ข้อมูลตำรวจ")
            .addFields(
                {
                    name: "ข้อมูล IC",
                    value:
                        `เลขนำหน้า : ${officer.prefix || "-"}\n` +
                        `ชื่อ : ${officer.fullname || "-"}\n` +
                        `เบอร์โทร : ${officer.phone || "-"}\n` +
                        `วันเข้าหน่วยงาน : ${officer.join_date || "-"}`
                },
                {
                    name: "ข้อมูล OC",
                    value:
                        `ชื่อตามบัญชี : ${officer.account_name || "-"}\n` +
                        `เลขบัญชี : ${officer.account_number || "-"}`
                }
            )
            .setTimestamp();

        const row = new ActionRowBuilder()
    .addComponents(
        new ButtonBuilder()
            .setCustomId(
                `edit_officer_${officer.account_number}`
            )
            .setLabel("แก้ไขข้อมูล")
            .setEmoji("✏️")
            .setStyle(ButtonStyle.Primary),

        new ButtonBuilder()
            .setCustomId(
                `delete_officer_${officer.account_number}`
            )
            .setLabel("ลบข้อมูล")
            .setEmoji("🗑️")
            .setStyle(ButtonStyle.Danger)
    );

return interaction.reply({
    embeds: [embed],
    components: [row],
    ephemeral: true
});

    } catch (err) {

        console.error(
            "SEARCH OFFICER ERROR:",
            err
        );

        return interaction.reply({
            content:
                "❌ เกิดข้อผิดพลาดในการค้นหาข้อมูล",
            ephemeral: true
        });

    }
}
/* ==========================
   DELETE OFFICER
   ========================== */

if (
    interaction.customId.startsWith(
        "delete_officer_"
    )
) {

    if (
        !interaction.member.roles.cache.has(
            COMMAND_ROLE_ID
        )
    ) {

        return interaction.reply({
            content:
                "❌ เฉพาะหัวหน้าหน่วยงานเท่านั้น",
            ephemeral: true
        });

    }

    const accountNumber =
        interaction.customId.replace(
            "delete_officer_",
            ""
        );

    const officers =
        loadOfficers();

    const index =
        officers.findIndex(
            x =>
                x.account_number ===
                accountNumber
        );

    if (index === -1) {

        return interaction.reply({
            content:
                "❌ ไม่พบข้อมูลตำรวจ",
            ephemeral: true
        });

    }

    const officer =
        officers[index];

    officers.splice(index, 1);

    saveOfficers(officers);

    return interaction.update({
        embeds: [
            new EmbedBuilder()
                .setColor("Red")
                .setTitle("🗑️ ลบข้อมูลตำรวจแล้ว")
                .setDescription(
                    `ชื่อ: ${officer.fullname}`
                )
        ],
        components: []
    });

}
/* ==========================
   EDIT OFFICER BUTTON
   ========================== */

if (
    interaction.customId.startsWith(
        "edit_officer_"
    )
) {

    const accountNumber =
        interaction.customId.replace(
            "edit_officer_",
            ""
        );

    const officers =
        loadOfficers();

    const officer =
        officers.find(
            x =>
                x.account_number ===
                accountNumber
        );

    if (!officer) {

        return interaction.reply({
            content:
                "❌ ไม่พบข้อมูลตำรวจ",
            ephemeral: true
        });

    }

    const modal =
        new ModalBuilder()
            .setCustomId(
                `edit_officer_modal_${accountNumber}`
            )
            .setTitle("แก้ไขข้อมูลตำรวจ");

    const phone =
        new TextInputBuilder()
            .setCustomId("phone")
            .setLabel("เบอร์โทร IC")
            .setStyle(
                TextInputStyle.Short
            )
            .setValue(
                officer.phone || ""
            );

    const accountName =
        new TextInputBuilder()
            .setCustomId(
                "account_name"
            )
            .setLabel(
                "ชื่อตามบัญชี"
            )
            .setStyle(
                TextInputStyle.Short
            )
            .setValue(
                officer.account_name ||
                ""
            );

    modal.addComponents(
        new ActionRowBuilder()
            .addComponents(phone),

        new ActionRowBuilder()
            .addComponents(
                accountName
            )
    );

    return interaction.showModal(
        modal
    );

}
/* ==========================
   EDIT OFFICER SUBMIT
   ========================== */

if (
    interaction.isModalSubmit() &&
    interaction.customId.startsWith(
        "edit_officer_modal_"
    )
) {

    const accountNumber =
        interaction.customId.replace(
            "edit_officer_modal_",
            ""
        );

    const officers =
        loadOfficers();

    const officer =
        officers.find(
            x =>
                x.account_number ===
                accountNumber
        );

    if (!officer) {

        return interaction.reply({
            content:
                "❌ ไม่พบข้อมูลตำรวจ",
            ephemeral: true
        });

    }

    officer.phone =
        interaction.fields.getTextInputValue(
            "phone"
        );

    officer.account_name =
        interaction.fields.getTextInputValue(
            "account_name"
        );

    officer.updated_by =
        interaction.user.id;

    officer.updated_at =
        new Date().toISOString();

    saveOfficers(officers);

    const officerLog =
    client.channels.cache.get(
        OFFICER_LOG_CHANNEL_ID
    );

if (officerLog) {

    await officerLog.send({
        embeds: [
            new EmbedBuilder()
                .setColor("Yellow")
                .setTitle("✏️ แก้ไขข้อมูลตำรวจ")
                .addFields(
                    {
                        name: "ชื่อ IC",
                        value: officer.fullname
                    },
                    {
                        name: "แก้ไขโดย",
                        value: `<@${interaction.user.id}>`
                    }
                )
                .setTimestamp()
        ]
    });

}

    return interaction.reply({
        content:
            "✅ แก้ไขข้อมูลตำรวจเรียบร้อยแล้ว",
        ephemeral: true
    });

}
});

/* ================= LOGIN ================= */
if (!process.env.DISCORD_TOKEN) {
  console.error('❌ DISCORD_TOKEN is missing!');
  process.exit(1);
}

client.login(process.env.DISCORD_TOKEN);
