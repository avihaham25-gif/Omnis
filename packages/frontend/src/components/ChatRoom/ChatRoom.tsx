import { useEffect, useState } from 'react';

import { useNavigate } from 'react-router-dom';

import { useRoomStore } from '../../stores/room-store';

import { useSessionStore } from '../../stores/session-store';

import { useSidebarStore } from '../../stores/sidebar-store';

import { api } from '../../services/api';

import { applyRoomState, type RoomStateResponse } from '../../hooks/useRoom';

import type { NumericAlias } from '@omnis/shared';

import { StatusBar } from '../StatusBar';

import { MessageList } from './MessageList';

import { MessageInput } from './MessageInput';

import { VotePanel } from './VotePanel';

import { SystemPromptDisplay } from './SystemPromptDisplay';



function formatRoomTitle(superTopicName: string | null, subTopicName: string | null): string {

  const superName = superTopicName?.trim() ?? '';

  const subName = subTopicName?.trim() ?? '';

  if (superName && subName) return `${superName}: ${subName}`;

  if (subName) return subName;

  if (superName) return superName;

  return 'חדר דיון';

}



/**

 * ChatRoom Container — assembles all chat room sub-components.

 * Shows SystemPrompt on first entry, then the chat interface.

 * Reads from useRoomStore for messages, participants, votes.

 * Reads from useSessionStore for current user's alias.

 */

export function ChatRoom() {

  const navigate = useNavigate();

  const {

    participants,

    messages,

    systemPrompt,

    activeVote,

    myAlias,

    superTopicName,

    subTopicName,

    setTopicNames,

    setSystemPrompt,

    setParticipants,

    setRoomStatus,

    setBaselineAssumptionsId,

  } = useRoomStore();

  const currentRoomId = useSessionStore((s) => s.currentRoomId);

  const setMyAlias = useRoomStore((s) => s.setMyAlias);

  const [hasAgreedToPrompt, setHasAgreedToPrompt] = useState(false);



  const chatTitle = formatRoomTitle(superTopicName, subTopicName);



  // Ensure full topic names from REST when store only has partial sidebar data

  useEffect(() => {

    if (!currentRoomId) return;

    if (superTopicName?.trim() && subTopicName?.trim()) return;



    let cancelled = false;



    api.getRoomState(currentRoomId)

      .then((state) => {

        if (cancelled) return;

        applyRoomState(state as RoomStateResponse, {

          setSystemPrompt,

          setParticipants,

          setRoomStatus,

          setBaselineAssumptionsId,

          setTopicNames,

        });

      })

      .catch(() => {

        const sidebarChat = useSidebarStore

          .getState()

          .chats.find((c) => c.roomId === currentRoomId);

        if (!cancelled && sidebarChat) {

          setTopicNames(sidebarChat.superTopicName ?? '', sidebarChat.subTopicName ?? '');

        }

      });



    return () => {

      cancelled = true;

    };

  }, [

    currentRoomId,

    superTopicName,

    subTopicName,

    setTopicNames,

    setSystemPrompt,

    setParticipants,

    setRoomStatus,

    setBaselineAssumptionsId,

  ]);



  const handleClose = () => {

    navigate('/rooms');

  };



  const handleJoined = (alias: NumericAlias) => {

    setMyAlias(alias);

    if (currentRoomId) {

      useSidebarStore.getState().setAlias(currentRoomId, alias);

    }

  };



  if (!currentRoomId) {

    return (

      <div className="flex items-center justify-center h-full text-accent-muted">

        בחר חדר דיון להצטרפות

      </div>

    );

  }



  // Show system prompt agreement screen if prompt exists and user hasn't agreed yet

  if (systemPrompt && systemPrompt.clauses.length > 0 && !hasAgreedToPrompt) {

    return (

      <SystemPromptDisplay

        prompt={systemPrompt}

        onAgree={() => setHasAgreedToPrompt(true)}

        onDecline={() => {

          // Navigate back — user declined the room's rules

          window.history.back();

        }}

      />

    );

  }



  return (

    <div className="relative flex flex-col h-[calc(100vh-theme(spacing.header)-3rem)] bg-charcoal">

      {/* Chat header — close button + centered title */}

      <div

        className="relative flex items-center shrink-0 px-14 py-3 border-b border-charcoal-50/20"

        style={{ backgroundColor: 'rgba(15, 22, 41, 0.6)' }}

      >

        <button

          type="button"

          onClick={handleClose}

          className="absolute left-3 top-1/2 -translate-y-1/2 flex items-center justify-center w-9 h-9 rounded-lg text-lg font-medium text-slate-300 transition-colors hover:text-white hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/50"

          style={{

            backgroundColor: 'rgba(15, 22, 41, 0.85)',

            border: '1px solid rgba(59, 130, 246, 0.2)',

          }}

          aria-label="סגור חדר דיון"

        >

          ✕

        </button>

        <h2

          dir="rtl"

          className="w-full min-w-0 text-sm font-semibold text-white text-center overflow-hidden text-ellipsis whitespace-nowrap"

          title={chatTitle}

        >

          {chatTitle}

        </h2>

      </div>



      {/* Status Bar — participants and reputation */}

      <StatusBar

        participants={participants.map((alias) => ({

          alias,

          stars: [],

        }))}

        currentAlias={myAlias ?? undefined}

      />



      {/* System prompt summary (collapsed) */}

      {systemPrompt && systemPrompt.clauses.length > 0 && (

        <div className="px-4 py-2 bg-surface/30 border-b border-charcoal-50/20 text-xs text-accent-dim">

          📋 נושא: {systemPrompt.clauses[0].content.slice(0, 60)}

          {systemPrompt.clauses[0].content.length > 60 ? '...' : ''}

        </div>

      )}



      {/* Active Vote Panel */}

      {activeVote && <VotePanel voteId={activeVote.voteId} status={activeVote.status} />}



      {/* Messages Area */}

      <MessageList messages={messages} myAlias={myAlias} />



      {/* Message Input */}

      <MessageInput

        roomId={currentRoomId}

        isJoined={myAlias != null}

        onJoined={handleJoined}

      />

    </div>

  );

}


