import { useMemo } from 'react';
import { useAuiState } from '@assistant-ui/react';
import type { ToolCallMessagePartComponent } from '@assistant-ui/react';
import { lastUserImageSources } from '@/utils/chatPhotoAttachment';
import {
  FoodPhotoEstimateCard,
  type EstimateToolResult,
} from './FoodPhotoEstimateCard';

export const FoodPhotoEstimateToolUI: ToolCallMessagePartComponent<
  { image_url?: string; meal_type?: string; entry_date?: string },
  EstimateToolResult | string
> = ({ args, result, status, toolName }) => {
  const isMealDescription = toolName === 'sparky_estimate_meal_description';
  // The photo that was sent in the chat, offered for the diary entry too.
  // Taken from the messages before this estimate's own message, never from a
  // later one in the thread.
  const messages = useAuiState((s) => s.thread.messages);
  const ownMessageId = useAuiState((s) => s.message.id);
  // A meal written or dictated in words has no photo of its own; never attach
  // an earlier, unrelated image from the thread to it.
  const photoSources = useMemo(() => {
    if (isMealDescription) return [];
    const own = messages.findIndex((m) => m.id === ownMessageId);
    return own < 0 ? [] : lastUserImageSources(messages.slice(0, own));
  }, [messages, ownMessageId, isMealDescription]);
  return (
    <FoodPhotoEstimateCard
      args={args}
      result={result}
      status={status}
      isMealDescription={isMealDescription}
      photoSources={photoSources}
    />
  );
};
