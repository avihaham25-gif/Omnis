import { v4 as uuidv4 } from 'uuid';
import { redis } from '../redis/index.js';
import { REDIS_KEYS, REDIS_TTL, serialize, deserialize } from '../redis/index.js';
import { validateSystemPrompt } from './chat-room-manager.js';
import type { SystemPrompt, NumericAlias, Vote, VoteResult } from '@omnis/shared';

/**
 * Proposes a change to the room's system prompt.
 *
 * ANONYMITY:
 * - Stores ONLY the proposer's numeric alias (1-5), NOT their session token
 * - The vote hash in Redis contains no identifying information
 * - TTL of 5 minutes ensures votes auto-expire (no data accumulation)
 *
 * @param roomId - The room where the change is proposed
 * @param proposerAlias - The numeric alias (1-5) of the proposer (NOT a token)
 * @param newPrompt - The proposed new system prompt
 * @returns The created Vote object
 * @throws Error if the proposed prompt is invalid
 */
export async function proposeChange(
  roomId: string,
  proposerAlias: NumericAlias,
  newPrompt: SystemPrompt
): Promise<Vote> {
  // Validate the proposed prompt
  const validation = validateSystemPrompt(newPrompt);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const voteId = uuidv4();
  const voteKey = REDIS_KEYS.vote(voteId);

  // Store vote state in Redis — NO session tokens, only alias numbers
  await redis.hset(voteKey, {
    roomId,
    proposedPrompt: serialize(newPrompt),
    proposerAlias: proposerAlias.toString(),
    votesFor: serialize([proposerAlias]),
    votesAgainst: serialize([]),
    status: 'active',
  });

  // Set TTL — vote auto-expires after 5 minutes
  await redis.expire(voteKey, REDIS_TTL.VOTE);

  // Build the Vote object to return
  const vote: Vote = {
    id: voteId,
    roomId,
    proposedPrompt: newPrompt,
    proposerAlias,
    votes: new Map([[proposerAlias, true]]),
    status: 'active',
    requiredApprovals: 3,
  };

  return vote;
}

/**
 * Lua script for atomic vote casting.
 * Prevents duplicate votes and atomically checks the approval threshold.
 *
 * KEYS[1] = vote:{voteId}
 * ARGV[1] = voterAlias (number as string)
 * ARGV[2] = inFavor ("true" or "false")
 * ARGV[3] = requiredApprovals (3)
 * ARGV[4] = maxParticipants (5)
 *
 * Returns:
 *  "already_voted" — this alias already voted
 *  "vote_expired" — vote doesn't exist (expired)
 *  "vote_closed" — vote already approved/rejected
 *  "approved:{votesForCount}" — threshold reached
 *  "rejected:{votesAgainstCount}" — impossible to reach threshold
 *  "pending:{votesForCount}" — still waiting for more votes
 */
const CAST_VOTE_LUA = `
  -- Check vote exists
  local exists = redis.call('EXISTS', KEYS[1])
  if exists == 0 then
    return 'vote_expired'
  end

  -- Check status
  local status = redis.call('HGET', KEYS[1], 'status')
  if status ~= 'active' then
    return 'vote_closed'
  end

  -- Get current votes
  local votesForJson = redis.call('HGET', KEYS[1], 'votesFor')
  local votesAgainstJson = redis.call('HGET', KEYS[1], 'votesAgainst')

  local voterAlias = ARGV[1]

  -- Check if already voted (check both arrays for the alias)
  if string.find(votesForJson, voterAlias) or string.find(votesAgainstJson, voterAlias) then
    return 'already_voted'
  end

  -- Add the vote
  local inFavor = ARGV[2] == 'true'
  if inFavor then
    -- Parse, add, re-serialize votesFor
    local forList = votesForJson:sub(2, -2) -- remove [ and ]
    if #forList > 0 then
      votesForJson = '[' .. forList .. ',' .. voterAlias .. ']'
    else
      votesForJson = '[' .. voterAlias .. ']'
    end
    redis.call('HSET', KEYS[1], 'votesFor', votesForJson)
  else
    -- Parse, add, re-serialize votesAgainst
    local againstList = votesAgainstJson:sub(2, -2)
    if #againstList > 0 then
      votesAgainstJson = '[' .. againstList .. ',' .. voterAlias .. ']'
    else
      votesAgainstJson = '[' .. voterAlias .. ']'
    end
    redis.call('HSET', KEYS[1], 'votesAgainst', votesAgainstJson)
  end

  -- Count votes
  local forCount = 0
  for _ in string.gmatch(votesForJson, '%d+') do forCount = forCount + 1 end
  local againstCount = 0
  for _ in string.gmatch(votesAgainstJson, '%d+') do againstCount = againstCount + 1 end

  local requiredApprovals = tonumber(ARGV[3])
  local maxParticipants = tonumber(ARGV[4])

  -- Check if approved (3+ in favor)
  if forCount >= requiredApprovals then
    redis.call('HSET', KEYS[1], 'status', 'approved')
    return 'approved:' .. forCount
  end

  -- Check if rejected (impossible to reach 3 approvals)
  local remainingVoters = maxParticipants - forCount - againstCount
  if forCount + remainingVoters < requiredApprovals then
    redis.call('HSET', KEYS[1], 'status', 'rejected')
    return 'rejected:' .. againstCount
  end

  return 'pending:' .. forCount
`;

/**
 * Casts a vote on an active proposal.
 *
 * Uses a Redis Lua script for atomicity — prevents duplicate votes
 * and calculates the approval threshold in a single atomic operation.
 *
 * @param voteId - The vote to cast on
 * @param voterAlias - The numeric alias (1-5) of the voter
 * @param inFavor - true to approve, false to reject
 * @returns VoteResult indicating the current state
 */
export async function castVote(
  voteId: string,
  voterAlias: NumericAlias,
  inFavor: boolean
): Promise<VoteResult> {
  const voteKey = REDIS_KEYS.vote(voteId);

  const result = (await redis.eval(
    CAST_VOTE_LUA,
    1,
    voteKey,
    voterAlias.toString(),
    inFavor ? 'true' : 'false',
    '3', // requiredApprovals
    '5' // maxParticipants
  )) as string;

  if (result === 'already_voted') {
    // Return current status without changing anything
    return await getVoteResultFromRedis(voteId);
  }

  if (result === 'vote_expired') {
    return { status: 'rejected' };
  }

  if (result === 'vote_closed') {
    return await getVoteResultFromRedis(voteId);
  }

  if (result.startsWith('approved:')) {
    // Get the proposed prompt and update the room's system prompt
    const proposedPromptJson = await redis.hget(voteKey, 'proposedPrompt');
    const roomId = await redis.hget(voteKey, 'roomId');

    if (proposedPromptJson && roomId) {
      const newPrompt = deserialize<SystemPrompt>(proposedPromptJson);
      // Update room's system prompt in Redis
      const roomKey = REDIS_KEYS.room(roomId);
      await redis.hset(roomKey, 'systemPrompt', proposedPromptJson);
      return { status: 'approved', newPrompt };
    }
    return { status: 'approved', newPrompt: { clauses: [] } };
  }

  if (result.startsWith('rejected:')) {
    return { status: 'rejected' };
  }

  // pending
  const currentVotes = parseInt(result.split(':')[1], 10);
  return { status: 'pending', currentVotes };
}

/**
 * Helper: gets the current vote result from Redis.
 */
async function getVoteResultFromRedis(voteId: string): Promise<VoteResult> {
  const voteKey = REDIS_KEYS.vote(voteId);
  const [status, votesForJson, proposedPromptJson] = await Promise.all([
    redis.hget(voteKey, 'status'),
    redis.hget(voteKey, 'votesFor'),
    redis.hget(voteKey, 'proposedPrompt'),
  ]);

  if (!status) {
    return { status: 'rejected' };
  }

  if (status === 'approved' && proposedPromptJson) {
    return {
      status: 'approved',
      newPrompt: deserialize<SystemPrompt>(proposedPromptJson),
    };
  }

  if (status === 'rejected') {
    return { status: 'rejected' };
  }

  const forCount = votesForJson
    ? (JSON.parse(votesForJson) as number[]).length
    : 0;
  return { status: 'pending', currentVotes: forCount };
}

/**
 * Gets the current status of a vote.
 */
export async function getVoteStatus(voteId: string): Promise<VoteResult> {
  return getVoteResultFromRedis(voteId);
}
