# Battle Presentation Flow

`BattlePresentationPhase` 是視覺與節奏層，核心 `PhaseMachine` 仍只負責 PREPARATION、BATTLE、PAUSED、RESULT 等流程狀態。

```mermaid
flowchart LR
    A["PREPARATION"] --> B["DEPLOYMENT"]
    B --> C["ADVANCE"]
    C --> D{"有遠程齊射?"}
    D -->|是| E["OPENING_VOLLEY"]
    D -->|否| F["CLASH"]
    E --> F
    F --> G["PRESSURE"]
    G --> H{"一方士氣潰敗?"}
    H -->|是| I["ROUT"]
    H -->|否| G
    I --> J{"勝負"}
    G --> J
    J -->|我方勝| K["VICTORY"]
    J -->|我方敗| L["DEFEAT"]
    K --> M["RESULT"]
    L --> M
```

## 階段判定

| 階段 | 判定與表現 |
| --- | --- |
| DEPLOYMENT | 戰鬥前 1.25 秒；顯示兩軍、關卡與「軍團列陣」。 |
| ADVANCE | 尚未接敵；群組向敵軍行軍，鏡頭保留兩軍。 |
| OPENING_VOLLEY | 已有遠程傷害或彈道且兩軍距離仍大於 115；可視彈道有上限，傷害仍依實際兵數。 |
| CLASH | 最近軍團距離 <= 112 或任一群組 engaged；顯示接敵線、火花與死亡。 |
| PRESSURE | 傷亡比 > 8% 或優勢差 > 12%；戰線依存活兵力加權移動。 |
| ROUT | 戰鬥超過 5 秒；任一方剩餘 <= 32% 且對方 > 45%，或自身 <= 18% 且落後至少 12%。 |
| VICTORY / DEFEAT | `BattleResult` 只建立一次，顯示結果事件後進入 RESULT。 |

## 士氣與優勢

- 每方士氣為存活比例乘以群組士氣加權值，範圍 0 至 1。
- 優勢為我方與敵方存活強度差，限制在 -1 至 1。
- 戰線 Y 使用存活／接敵群組的兵力加權中心；HUD 同步顯示士氣條與兵力。
- 訊息只在階段切換或重大事件短暫顯示，ROUT 階段保留潰敗提示，不逐擊洗版。

## 暫停與倍速

- 暫停時 FixedTimestep、技能冷卻與 presentation elapsed 一併停止。
- 1x、2x、4x 只改模擬時間倍率；相同 BattleState 在各倍速仍採相同事件與結果流程。

## 潰敗

- `setRouting()` 將敗方存活群組標記為 routing。
- routing 群組停止正常接敵與攻擊，但維持原地，不再向後撤退。
- ROUT 保留 0.8 秒的士氣崩潰提示與鏡頭收束，隨後直接建立勝負結果，避免長距離追擊拖延。
