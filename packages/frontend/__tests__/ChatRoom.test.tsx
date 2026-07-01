import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MessageBubble } from '../src/components/ChatRoom/MessageBubble';
import { MessageList } from '../src/components/ChatRoom/MessageList';
import { VotePanel } from '../src/components/ChatRoom/VotePanel';
import { SystemPromptDisplay } from '../src/components/ChatRoom/SystemPromptDisplay';
import { CreateRoom } from '../src/components/ChatRoom/CreateRoom';
import type { ProcessedMessage, NumericAlias } from '@omnis/shared';

// Mock socket-manager
vi.mock('../src/services/socket-manager', () => ({
  getSocket: vi.fn(() => ({ emit: vi.fn(), once: vi.fn() })),
}));

// Mock stores
vi.mock('../src/stores/session-store', () => ({
  useSessionStore: vi.fn((selector) =>
    selector?.({
      currentRoomId: 'room-1',
      sessionToken: 'token',
      activeRooms: [],
    }) ?? {}
  ),
}));

const mockMessages: ProcessedMessage[] = [
  { content: 'First message', senderAlias: 1 as NumericAlias, processingType: 'transformed', timestamp: new Date() },
  { content: 'Second message', senderAlias: 3 as NumericAlias, processingType: 'rewritten', timestamp: new Date() },
];

describe('MessageBubble', () => {
  it('should render message content', () => {
    render(<MessageBubble message={mockMessages[0]} isOwn={false} />);
    expect(screen.getByText('First message')).toBeInTheDocument();
  });

  it('should display sender alias as #number', () => {
    render(<MessageBubble message={mockMessages[0]} isOwn={false} />);
    expect(screen.getByText('#1')).toBeInTheDocument();
  });

  it('should NOT display profile images or names', () => {
    const { container } = render(<MessageBubble message={mockMessages[0]} isOwn={false} />);
    expect(container.querySelector('img')).toBeNull();
  });
});

describe('MessageList', () => {
  it('should render all messages', () => {
    render(<MessageList messages={mockMessages} myAlias={1 as NumericAlias} />);
    expect(screen.getByText('First message')).toBeInTheDocument();
    expect(screen.getByText('Second message')).toBeInTheDocument();
  });

  it('should show empty state when no messages', () => {
    render(<MessageList messages={[]} myAlias={null} />);
    expect(screen.getByText(/הדיון עדיין לא התחיל/)).toBeInTheDocument();
  });

  it('should have log role for accessibility', () => {
    render(<MessageList messages={mockMessages} myAlias={1 as NumericAlias} />);
    expect(screen.getByRole('log')).toBeInTheDocument();
  });
});

describe('VotePanel', () => {
  it('should show voting buttons when status is active', () => {
    render(<VotePanel voteId="v1" status="active" />);
    expect(screen.getByText('בעד')).toBeInTheDocument();
    expect(screen.getByText('נגד')).toBeInTheDocument();
  });

  it('should show approved message', () => {
    render(<VotePanel voteId="v1" status="approved" />);
    expect(screen.getByText(/ההצעה אושרה/)).toBeInTheDocument();
  });

  it('should show rejected message', () => {
    render(<VotePanel voteId="v1" status="rejected" />);
    expect(screen.getByText(/ההצעה נדחתה/)).toBeInTheDocument();
  });
});

describe('SystemPromptDisplay', () => {
  const mockPrompt = { clauses: [{ content: 'Rule 1' }, { content: 'Rule 2' }] };

  it('should render prompt clauses', () => {
    render(<SystemPromptDisplay prompt={mockPrompt} onAgree={vi.fn()} onDecline={vi.fn()} />);
    expect(screen.getByText('Rule 1')).toBeInTheDocument();
    expect(screen.getByText('Rule 2')).toBeInTheDocument();
  });

  it('should call onAgree when agree button clicked', () => {
    const onAgree = vi.fn();
    render(<SystemPromptDisplay prompt={mockPrompt} onAgree={onAgree} onDecline={vi.fn()} />);
    fireEvent.click(screen.getByText('מסכים/ה ומצטרף/ת'));
    expect(onAgree).toHaveBeenCalled();
  });

  it('should call onDecline when decline button clicked', () => {
    const onDecline = vi.fn();
    render(<SystemPromptDisplay prompt={mockPrompt} onAgree={vi.fn()} onDecline={onDecline} />);
    fireEvent.click(screen.getByText('לא מסכים/ה'));
    expect(onDecline).toHaveBeenCalled();
  });
});

describe('CreateRoom', () => {
  it('should render clause inputs', () => {
    render(<CreateRoom subTopicId="sub-1" onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByLabelText('סעיף 1')).toBeInTheDocument();
  });

  it('should add new clause when clicking add button', () => {
    render(<CreateRoom subTopicId="sub-1" onSubmit={vi.fn()} onCancel={vi.fn()} />);
    fireEvent.click(screen.getByText('+ הוסף סעיף'));
    expect(screen.getByLabelText('סעיף 2')).toBeInTheDocument();
  });

  it('should call onSubmit with clauses', () => {
    const onSubmit = vi.fn();
    render(<CreateRoom subTopicId="sub-1" onSubmit={onSubmit} onCancel={vi.fn()} />);
    const input = screen.getByLabelText('סעיף 1');
    fireEvent.change(input, { target: { value: 'Test clause content' } });
    fireEvent.click(screen.getByText('צור חדר'));
    expect(onSubmit).toHaveBeenCalledWith({ clauses: [{ content: 'Test clause content' }] });
  });

  it('should pre-fill with AI suggestion when provided', () => {
    const suggestion = { clauses: [{ content: 'AI suggested rule' }] };
    render(
      <CreateRoom subTopicId="sub-1" suggestedPrompt={suggestion} onSubmit={vi.fn()} onCancel={vi.fn()} />
    );
    expect(screen.getByDisplayValue('AI suggested rule')).toBeInTheDocument();
  });
});
