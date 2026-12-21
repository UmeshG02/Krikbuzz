import 'dotenv/config';
import { PrismaClient, UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

export const DEMO_TEAMS = [
  {
    id: 'team-mst',
    name: 'Mumbai Strikers',
    shortName: 'MST',
    color: '#38BDF8',
    secondaryColor: '#0C4A6E',
    players: [
      { id: 'mst-1', name: 'Aarav Kulkarni', role: 'batter', battingOrder: 1 },
      { id: 'mst-2', name: 'Dev Mehta', role: 'wicket_keeper', battingOrder: 2 },
      { id: 'mst-3', name: 'Kabir Deshmukh', role: 'batter', battingOrder: 3 },
      { id: 'mst-4', name: 'Vihaan Joshi', role: 'all_rounder', battingOrder: 4 },
      { id: 'mst-5', name: 'Arjun Sawant', role: 'batter', battingOrder: 5 },
      { id: 'mst-6', name: 'Rishabh Bane', role: 'all_rounder', battingOrder: 6 },
      { id: 'mst-7', name: 'Sameer Patil', role: 'all_rounder', battingOrder: 7 },
      { id: 'mst-8', name: 'Kunal Shinde', role: 'bowler', battingOrder: 8 },
      { id: 'mst-9', name: 'Pranav Gokhale', role: 'bowler', battingOrder: 9 },
      { id: 'mst-10', name: 'Nikhil Rao', role: 'bowler', battingOrder: 10 },
      { id: 'mst-11', name: 'Siddharth Iyer', role: 'bowler', battingOrder: 11 },
    ],
  },
  {
    id: 'team-bbl',
    name: 'Bengaluru Blasters',
    shortName: 'BBL',
    color: '#10B981',
    secondaryColor: '#064E3B',
    players: [
      { id: 'bbl-1', name: 'Reyansh Shetty', role: 'batter', battingOrder: 1 },
      { id: 'bbl-2', name: 'Ishaan Hegde', role: 'wicket_keeper', battingOrder: 2 },
      { id: 'bbl-3', name: 'Aditya Menon', role: 'batter', battingOrder: 3 },
      { id: 'bbl-4', name: 'Karthik Gowda', role: 'all_rounder', battingOrder: 4 },
      { id: 'bbl-5', name: 'Dhruv Verma', role: 'batter', battingOrder: 5 },
      { id: 'bbl-6', name: 'Tanmay Bhat', role: 'all_rounder', battingOrder: 6 },
      { id: 'bbl-7', name: 'Varun Reddy', role: 'all_rounder', battingOrder: 7 },
      { id: 'bbl-8', name: 'Rohan Nair', role: 'bowler', battingOrder: 8 },
      { id: 'bbl-9', name: 'Harshil Kumar', role: 'bowler', battingOrder: 9 },
      { id: 'bbl-10', name: 'Anirudh Murthy', role: 'bowler', battingOrder: 10 },
      { id: 'bbl-11', name: 'Yashwant Das', role: 'bowler', battingOrder: 11 },
    ],
  },
];

async function main() {
  console.log('Seeding Krikbuzz Live database...');

  // 1. Teams & Players
  for (const team of DEMO_TEAMS) {
    await prisma.team.upsert({
      where: { id: team.id },
      update: {
        name: team.name,
        shortName: team.shortName,
        color: team.color,
        secondaryColor: team.secondaryColor,
      },
      create: {
        id: team.id,
        name: team.name,
        shortName: team.shortName,
        color: team.color,
        secondaryColor: team.secondaryColor,
      },
    });

    for (const player of team.players) {
      await prisma.player.upsert({
        where: { id: player.id },
        update: {
          name: player.name,
          role: player.role,
          battingOrder: player.battingOrder,
          teamId: team.id,
        },
        create: {
          id: player.id,
          teamId: team.id,
          name: player.name,
          role: player.role,
          battingOrder: player.battingOrder,
        },
      });
    }
  }

  // 2. Always-live public demo match
  await prisma.match.upsert({
    where: { id: 'demo' },
    update: {},
    create: {
      id: 'demo',
      name: 'Mumbai Strikers vs Bengaluru Blasters',
      homeTeamId: 'team-mst',
      awayTeamId: 'team-bbl',
      currentCycle: 1,
      currentInningsId: 1,
      status: 'live',
      latestSeq: 0,
      isSimulated: true,
    },
  });

  // 3. Initial innings for demo match if none exist
  const existingInnings = await prisma.innings.findFirst({
    where: { matchId: 'demo' },
  });
  if (!existingInnings) {
    await prisma.innings.create({
      data: {
        matchId: 'demo',
        matchCycle: 1,
        inningsId: 1,
        displayInnings: 1,
        battingTeamId: 'team-mst',
        bowlingTeamId: 'team-bbl',
        status: 'live',
      },
    });
  }

  // 4. Admin account (strictly from env vars)
  const adminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || '';
  const adminName = process.env.ADMIN_NAME || 'Krikbuzz Admin';
  if (adminEmail && adminPassword.length >= 8) {
    const passwordHash = await bcrypt.hash(adminPassword, 12);
    await prisma.user.upsert({
      where: { email: adminEmail },
      update: { role: UserRole.admin, passwordHash, name: adminName },
      create: {
        email: adminEmail,
        passwordHash,
        name: adminName,
        role: UserRole.admin,
      },
    });
    console.log(`Seeded admin account: ${adminEmail}`);
  } else {
    console.log('Skipping admin seed (set ADMIN_EMAIL and ADMIN_PASSWORD >= 8 chars to seed admin).');
  }

  // 5. Optional demo fan account for safe walkthroughs
  const fanEmail = (process.env.DEMO_FAN_EMAIL || '').trim().toLowerCase();
  const fanPassword = process.env.DEMO_FAN_PASSWORD || '';
  const fanName = process.env.DEMO_FAN_NAME || 'Demo Cricket Fan';
  if (fanEmail && fanPassword.length >= 8) {
    const passwordHash = await bcrypt.hash(fanPassword, 12);
    await prisma.user.upsert({
      where: { email: fanEmail },
      update: { name: fanName },
      create: {
        email: fanEmail,
        passwordHash,
        name: fanName,
        role: UserRole.fan,
      },
    });
    console.log(`Seeded demo fan account: ${fanEmail}`);
  }

  console.log('Seed completed cleanly.');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
