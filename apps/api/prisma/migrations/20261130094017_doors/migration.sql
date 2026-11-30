-- CreateEnum
CREATE TYPE "DoorLockState" AS ENUM ('OPEN', 'CLOSED');

-- AlterTable
ALTER TABLE "DoorOpenEvent" ADD COLUMN     "doorId" TEXT,
ADD COLUMN     "doorName" TEXT;

-- CreateTable
CREATE TABLE "Door" (
    "id" TEXT NOT NULL,
    "buildingId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "location" TEXT,
    "mqttTopic" TEXT NOT NULL,
    "openSeconds" INTEGER NOT NULL DEFAULT 5,
    "isMain" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "lastState" "DoorLockState",
    "lastSeenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Door_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Door_mqttTopic_key" ON "Door"("mqttTopic");

-- CreateIndex
CREATE UNIQUE INDEX "Door_buildingId_name_key" ON "Door"("buildingId", "name");

-- CreateIndex
CREATE INDEX "DoorOpenEvent_doorId_createdAt_idx" ON "DoorOpenEvent"("doorId", "createdAt");

-- AddForeignKey
ALTER TABLE "DoorOpenEvent" ADD CONSTRAINT "DoorOpenEvent_doorId_fkey" FOREIGN KEY ("doorId") REFERENCES "Door"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Door" ADD CONSTRAINT "Door_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "Building"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Datos: la cerradura que ya tenía cada edificio pasa a ser su "Entrada principal",
-- con el mismo tópico y segundos, así un ESP32 ya instalado sigue funcionando.
INSERT INTO "Door" ("id", "buildingId", "name", "mqttTopic", "openSeconds", "isMain", "active", "createdAt", "updatedAt")
SELECT
  'door_' || b."id",
  b."id",
  'Entrada principal',
  COALESCE(NULLIF(TRIM(b."mqttTopic"), ''), 'portero/edificio/' || b."id" || '/cerradura'),
  b."lockOpenSeconds",
  true,
  true,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "Building" b;

UPDATE "DoorOpenEvent" e
SET "doorId" = 'door_' || e."buildingId", "doorName" = 'Entrada principal';
