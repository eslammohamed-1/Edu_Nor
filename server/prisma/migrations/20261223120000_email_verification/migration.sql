-- Email verification: the schema gained these objects without a migration, so any
-- database built from migrations alone failed on register/login (P2022).
-- IF NOT EXISTS: databases created with `prisma db push` already have them.

-- AlterTable
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "emailVerifiedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE IF NOT EXISTS "EmailVerificationToken" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailVerificationToken_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "EmailVerificationToken_token_key" ON "EmailVerificationToken"("token");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EmailVerificationToken_userId_idx" ON "EmailVerificationToken"("userId");

-- AddForeignKey
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'EmailVerificationToken_userId_fkey'
          AND conrelid = '"EmailVerificationToken"'::regclass
    ) THEN
        ALTER TABLE "EmailVerificationToken" ADD CONSTRAINT "EmailVerificationToken_userId_fkey"
            FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

-- Remaining drift between migrations and schema.prisma: `@updatedAt` columns have no DB default.
ALTER TABLE "PaymentOrder" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "QuestionBankItem" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "RedeemCode" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "StudentQuestionHistory" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "SubscriptionPlan" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "UserNote" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "UserStats" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "UserSubscription" ALTER COLUMN "updatedAt" DROP DEFAULT;
