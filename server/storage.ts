import { workspaces } from "@shared/schema";
import type { WorkspaceState } from "@shared/schema";
import { initialState } from "@shared/seed";
import { drizzle } from "drizzle-orm/better-sqlite3";
import Database from "better-sqlite3";
import { eq } from "drizzle-orm";
import {managedStorage,privateScope,durableGet,durableSet} from "./durable";
const sqlite = new Database("data.db");
sqlite.pragma("journal_mode = WAL");
sqlite.exec("CREATE TABLE IF NOT EXISTS workspaces (visitor TEXT PRIMARY KEY, payload TEXT NOT NULL)");
export const db=drizzle(sqlite);
export interface IStorage { getWorkspace(visitor:string):Promise<WorkspaceState>; putWorkspace(visitor:string,value:WorkspaceState):Promise<WorkspaceState>; }
export class DatabaseStorage implements IStorage {
  async getWorkspace(visitor:string):Promise<WorkspaceState> {
    if(managedStorage){
      const remote=await durableGet(privateScope(visitor),"workspace");
      if(remote)return remote as WorkspaceState;
    }
    const row=db.select().from(workspaces).where(eq(workspaces.visitor,visitor)).get();
    if(row){const value=JSON.parse(row.payload);if(managedStorage)await durableSet(privateScope(visitor),"workspace",value);return value;}
    return this.putWorkspace(visitor,structuredClone(initialState));
  }
  async putWorkspace(visitor:string,value:WorkspaceState):Promise<WorkspaceState> {
    if(managedStorage)await durableSet(privateScope(visitor),"workspace",value);
    db.insert(workspaces).values({visitor,payload:JSON.stringify(value)}).onConflictDoUpdate({target:workspaces.visitor,set:{payload:JSON.stringify(value)}}).run();
    return value;
  }
}
export const storage=new DatabaseStorage();
