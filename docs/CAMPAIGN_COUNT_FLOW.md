# Campaign Count Flow

```mermaid
flowchart TD
  C[Campaign armyRoster] -->|clone per troop| B[beforeBattleRoster snapshot]
  B --> G[ArmyGroup openingCount]
  B --> S[SoldierStore created rows]
  G --> A1[Battle CountAuditor]
  S --> A1
  R[Renderer rendered alive count] --> A1
  G --> F[BattleResult finalize once]
  F --> T[Per troop casualty row]
  T --> P[full wounded recovery]
  P --> W{Victory?}
  W -->|No| D[Defeat supply once]
  W -->|Yes| E[Victory reward once]
  D --> RS[Recruitment session]
  E --> RS
  RS --> N[Recruit selected troop]
  N --> A2[Campaign CountAuditor]
  A2 --> V{Victory session?}
  V -->|Yes| NS[Next-stage armyRoster]
  V -->|No| SR[Same-stage armyRoster]
  NS --> B2[Next Battle opening snapshot]
  SR --> B2
```

## Per-troop equations

```text
casualties = openingCount - survivingCount
wounded = casualties
permanentDeaths = 0
recoveredWounded = wounded
postBattleCount = openingCount
afterRecruitment = postBattleCount + recruitedCount
nextOpening = afterRecruitment
```

所有等式都逐兵種驗證，不只驗證總數。HeroState 完全獨立，不加入 armyRoster、SoldierStore 或士兵等式。

## Guards

- zero roster：BattleEngine 拒絕建立，不提供隱性兵力。
- duplicate result：`processedBattleIds` 阻止同一 BattleResult 重複套用。
- duplicate recruitment：session 綁定 sourceBattleId 與 outcome，已完成後不能再次套用。
- defeat recovery：戰敗 session 完成後維持原 stageIndex，只有勝利 session 會推進。
- mismatch：CountAuditor 回傳錯誤，GameController 不存檔、不推進並顯示 notice。
