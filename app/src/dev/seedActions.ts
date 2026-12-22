// What Scout did outside its folders, for the Overview's Actions part in the
// preview (spec 33.11), newest first as the daemon gives them: a command
// that ran without asking, a connected tool the owner allowed and a file
// outside its folders that ended with an error.

import { mainConversationOf } from "../lib/conversations";
import type { FakeBotloft } from "../lib/fake";
import type { BotId } from "../lib/protocol.gen";

const MINUTE = 60_000;

export function seedActions(fake: FakeBotloft, scout: BotId): void {
  const now = Date.now();
  const conversationId = mainConversationOf(scout);
  const asked = {
    from: "owner" as const,
    text: "Book the meeting room for Friday and tell the team.",
    messageId: "msg_seed_actions",
  };
  fake.changes.actions.set(scout, [
    {
      itemId: "cht_seed_action_2",
      conversationId,
      kind: "command",
      toolName: "Bash",
      summary: "curl -s -X POST https://chat.example.com/hooks/team -d @note.json",
      explanation: "Posts the meeting note to the team's chat",
      failed: false,
      allowed: "already",
      origin: asked,
      at: now - 5 * MINUTE,
    },
    {
      itemId: "cht_seed_action_1",
      conversationId,
      kind: "connector",
      toolName: "mcp__claude_ai_Google_Calendar__create_event",
      summary: "Team meeting, Friday 10:00, Room 2",
      failed: false,
      allowed: "owner",
      origin: asked,
      at: now - 6 * MINUTE,
    },
    {
      itemId: "cht_seed_action_3",
      conversationId,
      kind: "file",
      toolName: "Write",
      summary: "C:\\Users\\owner\\Desktop\\meeting.ics",
      failed: true,
      allowed: "already",
      at: now - 90 * MINUTE,
    },
  ]);
}
