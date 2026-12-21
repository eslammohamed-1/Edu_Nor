-- Phase 1: Question Bank items, student question history, and enhanced quiz attempts

-- CreateEnum
CREATE TYPE "QuestionDifficulty" AS ENUM ('easy', 'medium', 'hard');

-- CreateEnum
CREATE TYPE "ContentStatus" AS ENUM ('draft', 'published', 'archived');

-- CreateEnum
CREATE TYPE "AttemptMode" AS ENUM ('exam', 'practice');

-- CreateTable
CREATE TABLE "QuestionBankItem" (
    "id" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "grade" TEXT NOT NULL,
    "secondaryTrack" TEXT,
    "term" INTEGER,
    "subjectId" TEXT,
    "chapterId" TEXT,
    "lessonId" TEXT,
    "type" TEXT NOT NULL,
    "difficulty" "QuestionDifficulty" NOT NULL DEFAULT 'medium',
    "points" INTEGER NOT NULL DEFAULT 1,
    "stem" TEXT NOT NULL,
    "payloadJson" JSONB NOT NULL,
    "explanation" TEXT NOT NULL DEFAULT '',
    "learningOutcome" TEXT,
    "tagsJson" TEXT NOT NULL DEFAULT '[]',
    "isFreePreview" BOOLEAN NOT NULL DEFAULT false,
    "status" "ContentStatus" NOT NULL DEFAULT 'published',
    "sourceTag" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QuestionBankItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentQuestionHistory" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "attemptsCount" INTEGER NOT NULL DEFAULT 0,
    "correctCount" INTEGER NOT NULL DEFAULT 0,
    "wrongCount" INTEGER NOT NULL DEFAULT 0,
    "lastIsCorrect" BOOLEAN NOT NULL DEFAULT false,
    "lastAnswerJson" JSONB,
    "lastAnsweredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudentQuestionHistory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "QuestionBankItem_stage_grade_status_idx" ON "QuestionBankItem"("stage", "grade", "status");

-- CreateIndex
CREATE INDEX "QuestionBankItem_subjectId_status_idx" ON "QuestionBankItem"("subjectId", "status");

-- CreateIndex
CREATE INDEX "QuestionBankItem_chapterId_status_idx" ON "QuestionBankItem"("chapterId", "status");

-- CreateIndex
CREATE INDEX "QuestionBankItem_lessonId_status_idx" ON "QuestionBankItem"("lessonId", "status");

-- CreateIndex
CREATE INDEX "QuestionBankItem_difficulty_status_idx" ON "QuestionBankItem"("difficulty", "status");

-- CreateIndex
CREATE INDEX "QuestionBankItem_type_status_idx" ON "QuestionBankItem"("type", "status");

-- CreateIndex
CREATE UNIQUE INDEX "StudentQuestionHistory_userId_questionId_key" ON "StudentQuestionHistory"("userId", "questionId");

-- CreateIndex
CREATE INDEX "StudentQuestionHistory_userId_lastIsCorrect_idx" ON "StudentQuestionHistory"("userId", "lastIsCorrect");

-- CreateIndex
CREATE INDEX "StudentQuestionHistory_userId_lastAnsweredAt_idx" ON "StudentQuestionHistory"("userId", "lastAnsweredAt");

-- AddForeignKey
ALTER TABLE "QuestionBankItem" ADD CONSTRAINT "QuestionBankItem_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionBankItem" ADD CONSTRAINT "QuestionBankItem_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionBankItem" ADD CONSTRAINT "QuestionBankItem_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentQuestionHistory" ADD CONSTRAINT "StudentQuestionHistory_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentQuestionHistory" ADD CONSTRAINT "StudentQuestionHistory_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "QuestionBankItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable: QuizAttempt (allow dynamic bank attempts + timer/mode/flags)
ALTER TABLE "QuizAttempt" DROP CONSTRAINT "QuizAttempt_quizId_fkey";
ALTER TABLE "QuizAttempt" ALTER COLUMN "quizId" DROP NOT NULL;
ALTER TABLE "QuizAttempt"
    ADD COLUMN "mode" "AttemptMode" NOT NULL DEFAULT 'exam',
    ADD COLUMN "expiresAt" TIMESTAMP(3),
    ADD COLUMN "timedOut" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "flaggedQuestionIdsJson" TEXT NOT NULL DEFAULT '[]',
    ADD COLUMN "subjectId" TEXT,
    ADD COLUMN "grade" TEXT;

ALTER TABLE "QuizAttempt" ADD CONSTRAINT "QuizAttempt_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "Quiz"("id") ON DELETE SET NULL ON UPDATE CASCADE;
