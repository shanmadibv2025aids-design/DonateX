import { Donation } from '../models/Donation.model';
import { DonationRequest } from '../models/DonationRequest.model';
import { type INgo, NGO } from '../models/NGO.model';
import { ResourceCategory } from '../models/ResourceCategory.model';
import { type IUser } from '../models/User.model';
import { generateAiCompletion } from './aiProvider.service';
import { ensureDefaultCategories } from './category.service';
import { sanitizeUntrustedText } from './rag.service';

async function buildRoleContext(user: IUser, ngoProfile?: INgo | null): Promise<string> {
  if (user.role === 'admin') {
    const sevenDaysLater = new Date();
    sevenDaysLater.setUTCDate(sevenDaysLater.getUTCDate() + 7);

    const [
      totalDonations,
      pendingDonations,
      pendingRequests,
      pendingNgos,
      expiringSoon,
    ] = await Promise.all([
      Donation.countDocuments(),
      Donation.find({ status: 'Pending' }).select('title category totalQuantity unit').limit(8),
      DonationRequest.find({ status: 'pending' })
        .populate('donation', 'title category remainingQuantity unit')
        .select('requestedQuantity purpose')
        .limit(8),
      NGO.find({ verificationStatus: 'pending' })
        .select('organizationName registrationNumber')
        .limit(8),
      Donation.find({
        status: { $in: ['Available', 'Approved', 'Requested'] },
        remainingQuantity: { $gt: 0 },
        expiryDate: { $gte: new Date(), $lte: sevenDaysLater },
      })
        .select('title category remainingQuantity unit expiryDate')
        .limit(8),
    ]);

    return JSON.stringify({
      role: 'admin',
      totalDonations,
      pendingDonationsCount: pendingDonations.length,
      pendingDonations: pendingDonations.map((d) => ({
        title: d.title,
        category: d.category,
        qty: `${d.totalQuantity} ${d.unit}`,
      })),
      pendingRequestsCount: pendingRequests.length,
      pendingNgos: pendingNgos.map((n) => ({
        org: n.organizationName,
        reg: n.registrationNumber,
      })),
      expiringSoon: expiringSoon.map((e) => ({
        title: e.title,
        category: e.category,
        remaining: `${e.remainingQuantity} ${e.unit}`,
        expiryDate: e.expiryDate?.toISOString().slice(0, 10),
      })),
    });
  }

  if (user.role === 'donor') {
    const [myDonations, demandAgg] = await Promise.all([
      Donation.find({ donor: user._id })
        .select('title category totalQuantity remainingQuantity unit status expiryDate')
        .sort({ createdAt: -1 })
        .limit(12),
      DonationRequest.aggregate([
        { $match: { status: 'pending' } },
        {
          $lookup: {
            from: 'donations',
            localField: 'donation',
            foreignField: '_id',
            as: 'don',
          },
        },
        { $unwind: '$don' },
        { $group: { _id: '$don.category', pendingCount: { $sum: 1 } } },
      ]),
    ]);

    return JSON.stringify({
      role: 'donor',
      myDonations: myDonations.map((d) => ({
        title: d.title,
        category: d.category,
        remaining: `${d.remainingQuantity}/${d.totalQuantity} ${d.unit}`,
        status: d.status,
        expiryDate: d.expiryDate?.toISOString().slice(0, 10) ?? null,
      })),
      platformCategoryDemand: demandAgg,
    });
  }

  const startOfToday = new Date();
  startOfToday.setUTCHours(0, 0, 0, 0);

  const [availableDonations, myRequests] = await Promise.all([
    Donation.find({
      status: { $in: ['Available', 'Approved', 'Requested'] },
      remainingQuantity: { $gt: 0 },
      $or: [
        { expiryDate: null },
        { expiryDate: { $exists: false } },
        { expiryDate: { $gte: startOfToday } },
      ],
    })
      .select('title category remainingQuantity unit condition expiryDate pickupLocation')
      .sort({ expiryDate: 1, createdAt: -1 })
      .limit(15),
    ngoProfile
      ? DonationRequest.find({ ngo: ngoProfile._id })
          .populate('donation', 'title category')
          .select('requestedQuantity status')
          .limit(10)
      : Promise.resolve([]),
  ]);

  return JSON.stringify({
    role: 'ngo',
    ngoOrganization: ngoProfile?.organizationName ?? 'NGO',
    verificationStatus: ngoProfile?.verificationStatus ?? 'pending',
    availableInventory: availableDonations.map((d) => ({
      title: d.title,
      category: d.category,
      available: `${d.remainingQuantity} ${d.unit}`,
      condition: d.condition,
      expiryDate: d.expiryDate?.toISOString().slice(0, 10) ?? null,
      area: d.pickupLocation,
    })),
    myRecentRequests: myRequests,
  });
}

export async function runRoleAssistant(options: {
  user: IUser;
  ngoProfile?: INgo | null;
  question: string;
}): Promise<string> {
  const contextJson = await buildRoleContext(options.user, options.ngoProfile);

  const systemPrompt = [
    'You are the DonateX Platform AI Assistant.',
    `You are assisting an authenticated ${options.user.role.toUpperCase()} user.`,
    'Provide clear, concise, actionable answers grounded ONLY in the sanitized platform context provided.',
    'Do not fabricate statistics, PII, or access to unauthorized records.',
  ].join(' ');

  const userPrompt = `Role-Scoped Context (JSON):
${contextJson}

User Question: ${sanitizeUntrustedText(options.question)}`;

  return generateAiCompletion({
    systemPrompt,
    userPrompt,
    temperature: 0.25,
    maxTokens: 650,
  });
}

export async function suggestDonationCategory(options: {
  title: string;
  description: string;
}): Promise<{
  suggestedCategory: string;
  requiresExpiry: boolean;
  reason: string;
}> {
  await ensureDefaultCategories();
  const categories = await ResourceCategory.find({ isActive: true }).sort({ name: 1 });
  const categoryList = categories.map((c) => `${c.name} (requiresExpiry=${c.requiresExpiry})`).join(', ');

  const systemPrompt =
    'You categorize donated resources into one of the exact active DonateX categories. Respond in valid JSON with keys: "category", "reason".';

  const userPrompt = `Active Categories: ${categoryList}
Resource Title: ${sanitizeUntrustedText(options.title)}
Description: ${sanitizeUntrustedText(options.description)}

Return JSON only: {"category":"<exact category name>","reason":"<brief 1-sentence reason>"}`;

  const raw = await generateAiCompletion({
    systemPrompt,
    userPrompt,
    temperature: 0.1,
    maxTokens: 200,
  });

  const jsonMatch = /\{[\s\S]*\}/.exec(raw);
  let chosen = categories[0]?.name ?? 'Other';
  let reason = raw;

  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]) as { category?: string; reason?: string };
      const match = categories.find(
        (c) => c.name.toLowerCase() === (parsed.category || '').trim().toLowerCase()
      );
      if (match) {
        chosen = match.name;
      }
      if (parsed.reason) {
        reason = parsed.reason;
      }
    } catch {
      // Fallback to fuzzy text match if JSON parse fails
      const found = categories.find((c) => raw.toLowerCase().includes(c.name.toLowerCase()));
      if (found) chosen = found.name;
    }
  }

  const matchedCat = categories.find((c) => c.name === chosen);
  return {
    suggestedCategory: chosen,
    requiresExpiry: matchedCat?.requiresExpiry ?? false,
    reason,
  };
}

export async function generateIntelligentRecommendations(options: {
  user: IUser;
  ngoProfile?: INgo | null;
  query?: string;
  desiredQuantity?: number;
}): Promise<{
  summary: string;
  recommendations: {
    id: string;
    title: string;
    category: string;
    remainingQuantity?: number;
    unit?: string;
    expiryDate?: string;
    reason: string;
  }[];
}> {
  if (options.user.role === 'ngo') {
    const startOfToday = new Date();
    startOfToday.setUTCHours(0, 0, 0, 0);

    const available = await Donation.find({
      status: { $in: ['Available', 'Approved', 'Requested'] },
      remainingQuantity: { $gt: 0 },
      $or: [
        { expiryDate: null },
        { expiryDate: { $exists: false } },
        { expiryDate: { $gte: startOfToday } },
      ],
    })
      .select('title category description remainingQuantity unit expiryDate pickupLocation')
      .sort({ expiryDate: 1, remainingQuantity: -1 })
      .limit(12);

    const candidates = available.map((d) => ({
      id: d._id.toString(),
      title: d.title,
      category: d.category,
      remainingQuantity: d.remainingQuantity,
      unit: d.unit,
      expiryDate: d.expiryDate?.toISOString().slice(0, 10),
    }));

    const aiSummary = await generateAiCompletion({
      systemPrompt:
        'You are a humanitarian resource-matching advisor. Recommend the best available donations for the NGO, prioritizing category fit, sufficient quantity, and soonest expiry dates. Explain clearly why each match fits.',
      userPrompt: `NGO Mission: ${options.ngoProfile?.mission || 'General community relief'}
Need Query: ${sanitizeUntrustedText(options.query || 'High-impact essentials')}
Desired Quantity: ${options.desiredQuantity ?? 'Flexible'}
Available Candidates: ${JSON.stringify(candidates)}`,
      temperature: 0.2,
      maxTokens: 550,
    });

    const queryLower = (options.query || '').toLowerCase();
    const ranked = [...candidates]
      .sort((a, b) => {
        const aHit =
          (queryLower &&
            (a.title.toLowerCase().includes(queryLower) ||
              a.category.toLowerCase().includes(queryLower))) ||
          (options.desiredQuantity && (a.remainingQuantity ?? 0) >= options.desiredQuantity)
            ? 1
            : 0;
        const bHit =
          (queryLower &&
            (b.title.toLowerCase().includes(queryLower) ||
              b.category.toLowerCase().includes(queryLower))) ||
          (options.desiredQuantity && (b.remainingQuantity ?? 0) >= options.desiredQuantity)
            ? 1
            : 0;
        return bHit - aHit;
      })
      .slice(0, 5)
      .map((item) => ({
        ...item,
        reason: item.expiryDate
          ? `Available (${item.remainingQuantity} ${item.unit}); prioritize before ${item.expiryDate}`
          : `Available (${item.remainingQuantity} ${item.unit}) matching ${item.category}`,
      }));

    return { summary: aiSummary, recommendations: ranked };
  }

  if (options.user.role === 'donor') {
    const context = await buildRoleContext(options.user, options.ngoProfile);
    const aiSummary = await generateAiCompletion({
      systemPrompt:
        'You advise DonateX donors on what resources are most urgently needed based on platform demand and how to improve donation fulfillment.',
      userPrompt: `Context: ${context}\nDonor Question: ${sanitizeUntrustedText(
        options.query || 'What resources are most needed right now?'
      )}`,
      temperature: 0.25,
      maxTokens: 500,
    });

    const openRequests = await DonationRequest.find({ status: 'pending' })
      .populate('donation', 'category unit')
      .limit(10);

    const categoryCounts = new Map<string, number>();
    for (const req of openRequests) {
      const cat =
        req.donation && typeof req.donation === 'object' && 'category' in req.donation
          ? String((req.donation as { category: string }).category)
          : 'Other';
      categoryCounts.set(cat, (categoryCounts.get(cat) ?? 0) + 1);
    }

    const recommendations = Array.from(categoryCounts.entries()).map(([cat, count]) => ({
      id: cat,
      title: `High Demand: ${cat}`,
      category: cat,
      reason: `${count} active NGO request(s) currently pending in ${cat}`,
    }));

    return { summary: aiSummary, recommendations };
  }

  // Admin workflow & expiry prioritization
  const sevenDaysLater = new Date();
  sevenDaysLater.setUTCDate(sevenDaysLater.getUTCDate() + 7);

  const expiring = await Donation.find({
    status: { $in: ['Available', 'Approved', 'Requested'] },
    remainingQuantity: { $gt: 0 },
    expiryDate: { $gte: new Date(), $lte: sevenDaysLater },
  })
    .select('title category remainingQuantity unit expiryDate')
    .sort({ expiryDate: 1 })
    .limit(8);

  const context = await buildRoleContext(options.user, options.ngoProfile);
  const aiSummary = await generateAiCompletion({
    systemPrompt:
      'You are an operations intelligence advisor for DonateX administrators. Highlight urgent pending approvals, expiring stock requiring fast allocation, and workflow bottlenecks.',
    userPrompt: `Admin Platform Snapshot: ${context}\nFocus: ${sanitizeUntrustedText(
      options.query || 'Summarize urgent approvals and expiry priorities'
    )}`,
    temperature: 0.2,
    maxTokens: 550,
  });

  return {
    summary: aiSummary,
    recommendations: expiring.map((d) => ({
      id: d._id.toString(),
      title: d.title,
      category: d.category,
      remainingQuantity: d.remainingQuantity,
      unit: d.unit,
      expiryDate: d.expiryDate?.toISOString().slice(0, 10),
      reason: `Expiring on ${d.expiryDate?.toISOString().slice(0, 10)} — prioritize allocation`,
    })),
  };
}
