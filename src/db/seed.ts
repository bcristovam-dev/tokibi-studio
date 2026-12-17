import "dotenv/config";
import { randomBytes, scrypt as scryptCallback } from "node:crypto";
import { promisify } from "node:util";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const scrypt = promisify(scryptCallback);

async function hashDevPassword(plain: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const derivedKey = (await scrypt(plain, salt, 64)) as Buffer;
  return `scrypt$${salt}$${derivedKey.toString("hex")}`;
}

async function seed() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL não definida no ambiente.");
  }

  const client = postgres(databaseUrl, { max: 1 });
  const db = drizzle(client, { schema });

  try {
    console.log("Iniciando seed do Tokibi Studio...");

    const devEmail = "dev@tokibi.studio";
    const devPassword = process.env.TOKIBI_DEV_PASSWORD || "tokibi123";
    let [devUser] = await db.select().from(schema.users).where(eq(schema.users.email, devEmail));

    if (!devUser) {
      const passwordHash = await hashDevPassword(devPassword);
      [devUser] = await db
        .insert(schema.users)
        .values({
          email: devEmail,
          name: "Tokibi Developer",
          passwordHash,
        })
        .returning();
      if (!devUser) {
        throw new Error("Falha ao criar usuário inicial.");
      }
      console.log(`Usuário criado: ${devUser.email} (${devUser.id}) — senha dev: ${devPassword}`);
    } else if (!devUser.passwordHash) {
      const passwordHash = await hashDevPassword(devPassword);
      [devUser] = await db
        .update(schema.users)
        .set({ passwordHash, updatedAt: new Date() })
        .where(eq(schema.users.id, devUser.id))
        .returning();
      if (!devUser) {
        throw new Error("Falha ao atualizar usuário inicial.");
      }
      console.log(`Senha dev configurada para ${devEmail}: ${devPassword}`);
    } else {
      console.log(`Usuário já existente: ${devUser.email} (${devUser.id})`);
    }

    const demoSlug = "tokibi-demo";
    let [workspace] = await db
      .select()
      .from(schema.workspaces)
      .where(eq(schema.workspaces.slug, demoSlug));

    if (!workspace) {
      [workspace] = await db
        .insert(schema.workspaces)
        .values({
          name: "Tokibi Demo Workspace",
          slug: demoSlug,
          ownerId: devUser.id,
          settings: {
            timezone: "America/Sao_Paulo",
            maxProxyTimeoutMs: 15000,
          },
        })
        .returning();
      if (!workspace) {
        throw new Error("Falha ao criar workspace inicial.");
      }
      console.log(`Workspace criado: ${workspace.name} (${workspace.id})`);
    } else {
      console.log(`Workspace já existente: ${workspace.name} (${workspace.id})`);
    }

    await db
      .insert(schema.workspaceMembers)
      .values({
        workspaceId: workspace.id,
        userId: devUser.id,
        role: "owner",
      })
      .onConflictDoNothing();

    const existingConnections = await db
      .select()
      .from(schema.apiConnections)
      .where(eq(schema.apiConnections.workspaceId, workspace.id));

    let sampleConnection = existingConnections.find((c) => c.name === "Sample Users API");
    if (!sampleConnection) {
      [sampleConnection] = await db
        .insert(schema.apiConnections)
        .values({
          workspaceId: workspace.id,
          name: "Sample Users API",
          description: "API pública de exemplo para testes iniciais de DataSet e Dashboard.",
          method: "GET",
          accessMode: "read",
          url: "https://jsonplaceholder.typicode.com/users",
          defaultHeaders: [{ key: "Accept", value: "application/json", enabled: true }],
          defaultQueryParams: [],
          timeoutMs: 10000,
          requiresHitl: false,
          createdBy: devUser.id,
        })
        .returning();
      if (sampleConnection) {
        console.log(`Conexão de API criada: ${sampleConnection.name}`);
      }
    }

    const datasetSlug = "sample_users";
    const existingDatasets = await db
      .select()
      .from(schema.datasets)
      .where(eq(schema.datasets.workspaceId, workspace.id));

    let sampleDataset = existingDatasets.find((d) => d.slug === datasetSlug);
    if (!sampleDataset && sampleConnection) {
      [sampleDataset] = await db
        .insert(schema.datasets)
        .values({
          workspaceId: workspace.id,
          apiConnectionId: sampleConnection.id,
          name: "Usuários de Exemplo",
          slug: datasetSlug,
          description: "Base tabular de usuários de exemplo para validação inicial.",
          rootPath: "$",
          semanticLayer: {
            businessSummary: "Lista de usuários de demonstração com nome, e-mail e empresa.",
            columns: [
              {
                sourceKey: "id",
                displayName: "ID",
                description: "Identificador numérico do usuário",
                semanticType: "id",
              },
              {
                sourceKey: "name",
                displayName: "Nome",
                description: "Nome completo do usuário",
                semanticType: "dimension",
              },
              {
                sourceKey: "email",
                displayName: "E-mail",
                description: "Endereço de e-mail principal",
                semanticType: "dimension",
              },
            ],
          },
          cacheTtlSeconds: 300,
          isToolEnabled: true,
          createdBy: devUser.id,
        })
        .returning();
      if (sampleDataset) {
        console.log(`DataSet criado: ${sampleDataset.name}`);
      }
    }

    const dashboardSlug = "overview";
    const existingDashboards = await db
      .select()
      .from(schema.dashboards)
      .where(eq(schema.dashboards.workspaceId, workspace.id));

    let sampleDashboard = existingDashboards.find((d) => d.slug === dashboardSlug);
    if (!sampleDashboard) {
      [sampleDashboard] = await db
        .insert(schema.dashboards)
        .values({
          workspaceId: workspace.id,
          name: "Visão Geral",
          slug: dashboardSlug,
          description: "Dashboard inicial de demonstração do Tokibi Studio.",
          globalFilters: [],
          layoutConfig: { columns: 12, rowHeight: 80 },
          isPublished: false,
          createdBy: devUser.id,
        })
        .returning();

      if (sampleDashboard && sampleDataset) {
        await db.insert(schema.widgets).values({
          dashboardId: sampleDashboard.id,
          datasetId: sampleDataset.id,
          title: "Total de Usuários",
          widgetType: "kpi",
          position: { x: 0, y: 0, w: 4, h: 2 },
          config: {
            valueKey: "id",
            aggregation: "count",
            format: "number",
          },
          actionsConfig: [],
        });
      }
      if (sampleDashboard) {
        console.log(`Dashboard inicial criado: ${sampleDashboard.name}`);
      }
    }

    console.log("Seed concluído com sucesso!");
  } finally {
    await client.end();
  }
}

seed().catch((error) => {
  console.error("Erro ao executar seed:", error);
  process.exit(1);
});
