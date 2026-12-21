-- Stage 89: the figure a chat line is signed by (JSON `ChatFigureStamp`) - its
-- picture at the moment of writing and the players who could see it then.
ALTER TABLE "ChatMessage" ADD COLUMN "figure" TEXT;
