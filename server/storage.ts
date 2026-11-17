import { workspaces } from "@shared/schema";
import type { WorkspaceState } from "@shared/schema";
import { initialState } from "@shared/seed";
import { drizzle } from "drizzle-orm/better-sqlite3";
import Database from "better-sqlite3";
import { eq } from "drizzle-orm";
const sqlite = new Database("data.db");
sqlite.pragma("journal_mode = WAL");
sqlite.exec("CREATE TABLE IF NOT EXISTS workspaces (visitor TEXT PRIMARY KEY, payload TEXT NOT NULL)");
export const db=drizzle(sqlite);
export interface IStorage { getWorkspace(visitor:string):WorkspaceState; putWorkspace(visitor:string,value:WorkspaceState):WorkspaceState; }
export class DatabaseStorage implements IStorage {
  getWorkspace(visitor:string):WorkspaceState {
    const row=db.select().from(workspaces).where(eq(workspaces.visitor,visitor)).get();
    if(row)return JSON.parse(row.payload);
    return this.putWorkspace(visitor,structuredClone(initialState));
  }
  putWorkspace(visitor:string,value:WorkspaceState):WorkspaceState {
    db.insert(workspaces).values({visitor,payload:JSON.stringify(value)}).onConflictDoUpdate({target:workspaces.visitor,set:{payload:JSON.stringify(value)}}).run();
    return value;
  }
}
export const storage=new DatabaseStorage();
