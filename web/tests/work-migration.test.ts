import { it } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { MIGRATIONS } from "../src/server/schema.ts";

it("v6 preserves existing employees, attendance, sessions, absences and paid slips", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec("PRAGMA foreign_keys=OFF");
    for (const sql of MIGRATIONS.slice(0, 5)) db.exec(sql);
    db.exec(`
      PRAGMA foreign_keys=ON;
      INSERT INTO businesses(id,code,name,vertical,createdAt) VALUES('b','TEST','Cafe','restaurant',1);
      INSERT INTO staff(id,businessId,name,username,role,pinHash,createdAt) VALUES('s','b','Asha','asha','waiter','hash',1);
      INSERT INTO sessions VALUES('token','s','b',1,2);
      INSERT INTO employees(id,businessId,name,salary,startedOn,staffId) VALUES('e','b','Asha',450000,'2026-01-01','s');
      INSERT INTO absences VALUES('a','b','e','2026-01-01','2026-01-02','annual',1,NULL);
      INSERT INTO attendance VALUES('t','b','e','2026-01-03',1,2,NULL,'clock','s',1,2);
      INSERT INTO entries(id,businessId,date,ref,memo,source,createdAt) VALUES('j','b','2026-01-31','1','Pay','payroll',1);
      INSERT INTO payroll_runs VALUES('p','b','2026-01','1000','j',1);
      INSERT INTO payslips VALUES('e','2026-01','p','b',450000,0,0,0,450000,0,450000,0,0,450000,0,0,0);
    `);
    db.exec(MIGRATIONS[5]);
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
    const row = db.prepare(`SELECT e.staffId,e.email,p.net,s.clockOnly,a.kind,t.source
      FROM employees e JOIN sessions s ON s.staffId=e.staffId
      JOIN payslips p ON p.employeeId=e.id JOIN absences a ON a.employeeId=e.id
      JOIN attendance t ON t.employeeId=e.id`).get();
    assert.deepEqual({ ...row }, { staffId: "s", email: null, net: 450000, clockOnly: 0, kind: "annual", source: "clock" });
  } finally { db.close(); }
});
