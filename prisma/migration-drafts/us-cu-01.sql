BEGIN;

-- CreateEnum
CREATE TYPE "PieceReferenceProposalStatus" AS ENUM ('EN_ATTENTE_VALIDATION', 'ACCEPTEE', 'REFUSEE');

-- CreateEnum
CREATE TYPE "ModelPartListProposalStatus" AS ENUM ('EN_ATTENTE_VALIDATION', 'ACCEPTEE', 'REFUSEE');

-- CreateEnum
CREATE TYPE "ModelPartListProposalOperation" AS ENUM ('AJOUT', 'MODIFICATION', 'RETRAIT');

-- AlterTable
ALTER TABLE "PieceReference"
ADD COLUMN "createdAt" TIMESTAMP(3),
ADD COLUMN "createdById" TEXT,
ADD COLUMN "updatedAt" TIMESTAMP(3),
ADD COLUMN "updatedById" TEXT;

ALTER TABLE "PieceReference"
ALTER COLUMN "createdAt"
SET DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE
    "PieceReferenceProposal" (
        "id" TEXT NOT NULL,
        "partCode" TEXT NOT NULL,
        "name" TEXT NOT NULL,
        "status" "PieceReferenceProposalStatus" NOT NULL DEFAULT 'EN_ATTENTE_VALIDATION',
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "decidedAt" TIMESTAMP(3),
        "submittedById" TEXT NOT NULL,
        "decidedById" TEXT,
        "rejectionReason" TEXT,
        "pieceReferenceId" TEXT,
        CONSTRAINT "PieceReferenceProposal_pkey" PRIMARY KEY ("id")
    );

-- CreateTable
CREATE TABLE
    "PieceReferenceProposalItem" (
        "proposalId" TEXT NOT NULL,
        "sparePartId" TEXT NOT NULL,
        CONSTRAINT "PieceReferenceProposalItem_pkey" PRIMARY KEY ("proposalId", "sparePartId")
    );

-- CreateTable
CREATE TABLE
    "ModelPartListProposal" (
        "id" TEXT NOT NULL,
        "status" "ModelPartListProposalStatus" NOT NULL DEFAULT 'EN_ATTENTE_VALIDATION',
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "decidedAt" TIMESTAMP(3),
        "submittedById" TEXT NOT NULL,
        "decidedById" TEXT,
        "rejectionReason" TEXT,
        CONSTRAINT "ModelPartListProposal_pkey" PRIMARY KEY ("id")
    );

-- CreateTable
CREATE TABLE
    "ModelPartListProposalTarget" (
        "id" TEXT NOT NULL,
        "proposalId" TEXT NOT NULL,
        "voitureModelId" TEXT NOT NULL,
        "baseVersionId" TEXT,
        "publishedVersionId" TEXT,
        CONSTRAINT "ModelPartListProposalTarget_pkey" PRIMARY KEY ("id")
    );

-- CreateTable
CREATE TABLE
    "ModelPartListProposalLine" (
        "id" TEXT NOT NULL,
        "targetId" TEXT NOT NULL,
        "pieceReferenceId" TEXT NOT NULL,
        "operation" "ModelPartListProposalOperation" NOT NULL,
        "quantity" INTEGER,
        CONSTRAINT "ModelPartListProposalLine_pkey" PRIMARY KEY ("id")
    );

ALTER TABLE "ModelPartListProposalLine" ADD CONSTRAINT "ModelPartListProposalLine_operation_quantity_check" CHECK (
    (
        ("operation" IN ('AJOUT', 'MODIFICATION'))
        AND "quantity" IS NOT NULL
        AND "quantity" > 0
    )
    OR (
        ("operation" = ('RETRAIT'))
        AND "quantity" IS NULL
    )
);

ALTER TABLE "PieceReferenceProposal"
ADD CONSTRAINT "PieceReferenceProposal_status_consistency_check"
CHECK (
    (
        "status" = 'EN_ATTENTE_VALIDATION'
        AND "decidedAt" IS NULL
        AND "decidedById" IS NULL
        AND "rejectionReason" IS NULL
        AND "pieceReferenceId" IS NULL
    )
    OR (
        "status" = 'ACCEPTEE'
        AND "decidedAt" IS NOT NULL
        AND "decidedById" IS NOT NULL
        AND "rejectionReason" IS NULL
        AND "pieceReferenceId" IS NOT NULL
    )
    OR (
        "status" = 'REFUSEE'
        AND "decidedAt" IS NOT NULL
        AND "decidedById" IS NOT NULL
        AND "pieceReferenceId" IS NULL
        AND "rejectionReason" IS NOT NULL
        AND "rejectionReason" ~ U&'[^[:space:]\00A0\1680\2000-\200A\2028\2029\202F\205F\3000\FEFF]'
    )
);

ALTER TABLE "ModelPartListProposal"
ADD CONSTRAINT "ModelPartListProposal_status_consistency_check"
CHECK (
    (
        "status" = 'EN_ATTENTE_VALIDATION'
        AND "decidedAt" IS NULL
        AND "decidedById" IS NULL
        AND "rejectionReason" IS NULL
    )
    OR (
        "status" = 'ACCEPTEE'
        AND "decidedAt" IS NOT NULL
        AND "decidedById" IS NOT NULL
        AND "rejectionReason" IS NULL
    )
    OR (
        "status" = 'REFUSEE'
        AND "decidedAt" IS NOT NULL
        AND "decidedById" IS NOT NULL
        AND "rejectionReason" IS NOT NULL
       AND "rejectionReason" ~ U&'[^[:space:]\00A0\1680\2000-\200A\2028\2029\202F\205F\3000\FEFF]'
    )
);

ALTER TABLE "PieceReferenceProposal"
ADD CONSTRAINT "PieceReferenceProposal_partCode_normalized_check"
CHECK (
    "partCode" ~ U&'[^[:space:]\00A0\1680\2000-\200A\2028\2029\202F\205F\3000\FEFF]'
    AND "partCode" !~ U&'^[[:space:]\00A0\1680\2000-\200A\2028\2029\202F\205F\3000\FEFF]'
    AND "partCode" !~ U&'[[:space:]\00A0\1680\2000-\200A\2028\2029\202F\205F\3000\FEFF]$'
    AND "partCode" = UPPER("partCode")
);

ALTER TABLE "ModelPartListLine"
ADD CONSTRAINT "ModelPartListLine_quantity_positive_check"
CHECK("quantity" > 0)
NOT VALID;


-- CreateIndex
CREATE INDEX "PieceReferenceProposal_status_createdAt_idx" ON "PieceReferenceProposal" ("status", "createdAt");

-- CreateIndex
CREATE INDEX "PieceReferenceProposal_partCode_status_idx" ON "PieceReferenceProposal" ("partCode", "status");

-- CreateIndex
CREATE INDEX "PieceReferenceProposal_submittedById_idx" ON "PieceReferenceProposal" ("submittedById");

-- CreateIndex
CREATE INDEX "PieceReferenceProposalItem_sparePartId_idx" ON "PieceReferenceProposalItem" ("sparePartId");

-- CreateIndex
CREATE INDEX "ModelPartListProposal_status_createdAt_idx" ON "ModelPartListProposal" ("status", "createdAt");

-- CreateIndex
CREATE INDEX "ModelPartListProposal_submittedById_idx" ON "ModelPartListProposal" ("submittedById");

-- CreateIndex
CREATE INDEX "ModelPartListProposal_decidedById_idx" ON "ModelPartListProposal" ("decidedById");

-- CreateIndex
CREATE UNIQUE INDEX "ModelPartListProposalTarget_publishedVersionId_key" ON "ModelPartListProposalTarget" ("publishedVersionId");

-- CreateIndex
CREATE INDEX "ModelPartListProposalTarget_voitureModelId_idx" ON "ModelPartListProposalTarget" ("voitureModelId");

-- CreateIndex
CREATE INDEX "ModelPartListProposalTarget_baseVersionId_idx" ON "ModelPartListProposalTarget" ("baseVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "ModelPartListProposalTarget_proposalId_voitureModelId_key" ON "ModelPartListProposalTarget" ("proposalId", "voitureModelId");

-- CreateIndex
CREATE INDEX "ModelPartListProposalLine_pieceReferenceId_idx" ON "ModelPartListProposalLine" ("pieceReferenceId");

-- CreateIndex
CREATE UNIQUE INDEX "ModelPartListProposalLine_targetId_pieceReferenceId_key" ON "ModelPartListProposalLine" ("targetId", "pieceReferenceId");

-- AddForeignKey
ALTER TABLE "PieceReferenceProposal" ADD CONSTRAINT "PieceReferenceProposal_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceReferenceProposal" ADD CONSTRAINT "PieceReferenceProposal_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceReferenceProposal" ADD CONSTRAINT "PieceReferenceProposal_pieceReferenceId_fkey" FOREIGN KEY ("pieceReferenceId") REFERENCES "PieceReference" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceReferenceProposalItem" ADD CONSTRAINT "PieceReferenceProposalItem_proposalId_fkey" FOREIGN KEY ("proposalId") REFERENCES "PieceReferenceProposal" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceReferenceProposalItem" ADD CONSTRAINT "PieceReferenceProposalItem_sparePartId_fkey" FOREIGN KEY ("sparePartId") REFERENCES "SparePart" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ModelPartListProposal" ADD CONSTRAINT "ModelPartListProposal_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ModelPartListProposal" ADD CONSTRAINT "ModelPartListProposal_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ModelPartListProposalTarget" ADD CONSTRAINT "ModelPartListProposalTarget_proposalId_fkey" FOREIGN KEY ("proposalId") REFERENCES "ModelPartListProposal" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ModelPartListProposalTarget" ADD CONSTRAINT "ModelPartListProposalTarget_voitureModelId_fkey" FOREIGN KEY ("voitureModelId") REFERENCES "VoitureModel" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ModelPartListProposalTarget" ADD CONSTRAINT "ModelPartListProposalTarget_baseVersionId_fkey" FOREIGN KEY ("baseVersionId") REFERENCES "ModelPartListVersion" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ModelPartListProposalTarget" ADD CONSTRAINT "ModelPartListProposalTarget_publishedVersionId_fkey" FOREIGN KEY ("publishedVersionId") REFERENCES "ModelPartListVersion" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ModelPartListProposalLine" ADD CONSTRAINT "ModelPartListProposalLine_targetId_fkey" FOREIGN KEY ("targetId") REFERENCES "ModelPartListProposalTarget" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ModelPartListProposalLine" ADD CONSTRAINT "ModelPartListProposalLine_pieceReferenceId_fkey" FOREIGN KEY ("pieceReferenceId") REFERENCES "PieceReference" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceReference" ADD CONSTRAINT "PieceReference_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceReference" ADD CONSTRAINT "PieceReference_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateUniqueIndex
CREATE UNIQUE INDEX "PieceReferenceProposal_pending_partCode_key"
ON "PieceReferenceProposal" ("partCode")
WHERE "status" = ('EN_ATTENTE_VALIDATION');

COMMIT;