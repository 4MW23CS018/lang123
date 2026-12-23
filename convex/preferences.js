import { mutation } from "./_generated/server";
import { v } from "convex/values";

export const saveOnboarding = mutation({
  args: {
    userId: v.id("users"),
    preferences: v.string(),
    reminderTime: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    // Merge, so changing one setting does not erase the other answers.
    const user = await ctx.db.get(args.userId);
    let old = {};
    try { old = JSON.parse(user?.preferences || "{}"); } catch { /* ignore bad data */ }
    await ctx.db.patch(args.userId, {
      onboardingCompleted: true,
      preferences: JSON.stringify({ ...old, ...JSON.parse(args.preferences) }),
      ...(args.reminderTime ? { reminderTime: args.reminderTime } : {}),
    });
  },
});