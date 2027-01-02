# LocalMuse（本機繆思）

**把聊天、圖片、影片與音樂生成，集中在自己電腦上的單人 AI 工作台。**

LocalMuse 將本機模型、推論引擎和作品管理整合在同一個介面。介面以繁體中文為主，不需要註冊帳號；對話、附件與作品保存在本機。

> **目前定位：Windows 本機專案，尚非下載後即可在任何電腦執行的一鍵安裝包。** GitHub 不包含大型模型、runtime、私人資料或生成作品。部分環境與語音功能仍依賴原電腦的設定。已完成實測的功能與實驗項目分開列示，不代表所有模型、解析度與硬體組合都已驗證。

## 目錄

- [功能與支援範圍](#features)
- [日常啟動與關閉](#quick-start)
- [新電腦安裝與環境準備](#installation)
- [模型放置與選擇](#models)
- [操作方式](#usage)
- [影片畫質、顯存與放大輸出](#video-quality)
- [實機效能與驗證](#validation)
- [專案結構與服務](#structure)
- [資料備份與Git](#backup)
- [常見問題](#faq)
- [測試與延伸文件](#development)

<a id="features"></a>

## 功能與支援範圍

| 功能 | 引擎／模型 | 目前範圍與限制 |
| --- | --- | --- |
| 文字聊天 | llama.cpp／GGUF | 選擇本機模型，建立、重新命名及切換對話；首次使用需要載入模型 |
| 圖片問答 | llama.cpp／相容視覺模型 | 需要對應的視覺投影檔，不能把一般文字模型直接當作視覺模型 |
| Log 檔案問答 | llama.cpp＋程式篩選 | 支援 `.log` 與 `.log.1`、`.log (2).0` 等輪替檔，自動辨識 UTF-8／Big5；程式掃描整份檔案並統計，再依問題中的時間、關鍵字、等級或異常挑出相關紀錄給模型。一次一個檔案，上限10MB |
| 文字生成圖片 | Qwen Image 2.1／stable-diffusion.cpp | 原模型25步，支援中文提示詞，已驗證約1MP圖片 |
| 單張圖片指令編輯 | Qwen Image 2.1 | 使用一張參考圖描述修改；未開放多圖編輯 |
| 快速生成圖片 | SDXL Turbo／Diffusers | 4步、最長邊768像素；中文提示詞先由本機語言模型整理為英文 |
| 圖生圖 | SDXL Turbo img2img | 以原圖作生成起點，可能改變人物、物件與構圖 |
| 參考圖片生成 | SDXL Turbo＋IP-Adapter | 參考單張圖的外觀／風格，不保證精準人物或細節保留 |
| 文字生成影片 | MiniMax H3 | 原始20步或Turbo LoRA 8步，含音軌；網頁目前接受設定1–3秒 |
| 圖片生成影片 | MiniMax H3 | 含音軌，目前接受設定1秒；480p與高解析輸出尚未開放此模式 |
| 其他短片模型 | Wan2.1 T2V 1.3B／I2V 14B NF4 | 文生設定1–3秒、圖生設定1秒，16 FPS，不含音軌 |
| 720p／1080p輸出 | FFmpeg CPU Lanczos | H3先生成480p短片，再放大輸出；不是原生HD生成或AI超解析 |
| 音樂生成 | HeartMuLa 3B＋HeartCodec | 設定10–180秒、獨立歌詞欄，解碼自動選擇GPU／CPU |
| 音樂生成 | MiniMax Music 3 | 獨立環境，長度參數5–300秒；模型可能提前結束，長片未全面驗證 |
| 作品庫 | 本機佇列、SQLite與檔案 | 查看進度、停止生成、搜尋／播放／下載／刪除作品、恢復生成提示詞、種子及設定 |
| AI超解析實驗 | Real-ESRGAN ×2 | 已測試720p候選影片，尚未加入正式網頁選單或取代預設 |

語音朗讀、語音辨識及面對面介面沿用原專案整合；Whisper／Kokoro等模型仍依賴原電腦路徑，尚未完成可攜式整合，也未在本輪影片測試中全面驗證。

音樂已通過獨立推論與檔案流程測試，但與原工作流的聽感差異仍待確認。**產出可播放檔案，不等於旋律自然度或歌詞準確率已達標。**

<a id="quick-start"></a>

## 日常啟動與關閉

以下適用於**已經備妥模型與runtime的現有電腦**。

1. 在專案根目錄雙擊 `start.bat`。
2. 等待主控台顯示工作台網址，瀏覽器通常會自動開啟。
3. 若沒有自動開啟，手動前往 **http://127.0.0.1:8787/**。
4. 在「聊天」選擇模型開始對話，或到上方的「創作」做圖片、影片和音樂。

也可以在專案根目錄執行：

```powershell
python studio_launcher.py
```

不自動開啟瀏覽器：

```powershell
python studio_launcher.py --no-browser
```

**關閉方式：**先等待生成完成，再回到啟動的主控台按 `Ctrl+C`。關閉瀏覽器分頁不會關閉後端。修改程式或安裝模型後，關閉舊服務並重新執行 `start.bat`；網頁可再重新整理。

日常只需要根目錄的 `start.bat`。不要同時啟動完整與精簡介面，也不必每次重跑安裝工具。

<a id="installation"></a>

## 新電腦安裝與環境準備

### 已驗證的開發環境

| 項目 | 本機實測配置／需求 |
| --- | --- |
| 作業系統 | Windows；批次檔、可執行檔與目前環境配置以Windows為主 |
| GPU | NVIDIA RTX 3080 10GB；AMD Radeon 為實驗性支援（尚未實機驗證，見 [native/AMD.md](native/AMD.md)）；沒有支援的顯示卡時只能聊天 |
| 系統記憶體 | 32GB；大型模型會使用CPU卸載、磁碟映射與權重搬移 |
| Python | 3.12；基礎Python需已安裝可用的CUDA PyTorch |
| 生成環境 | 本機已驗證PyTorch 2.6.0＋CUDA 12.4；依賴見各模型文件 |
| Node.js | 需要可使用 `node:sqlite` 的版本，啟動器使用 `runtime/node/node.exe` |
| 磁碟 | 依選用模型而異；多組影像、影片與音樂模型合計會占用數十至數百GB，安裝／轉換還需要暫存空間 |

這是實測配置，**不是最低配備保證**。顯卡標示10GB，也不代表全部顯存都可供生成使用；桌面及其他程式同樣會占用空間。

### 取得程式碼

```powershell
git clone https://github.com/Shirwin913/LocalMuse.git
cd LocalMuse
```

若原本資料夾名稱是 `LocalModelLab`，可直接繼續使用；程式不要求資料夾一定叫LocalMuse。

### 準備順序

1. 安裝Python 3.12，確認 `python` 指向已具備CUDA PyTorch的環境。
2. 準備llama.cpp的 `llama-server.exe` 及其依賴，放在 `runtime/` 下；程式會在此資料夾內尋找它。
3. 準備支援 `node:sqlite` 的Node.js，讓執行檔位於 `runtime/node/node.exe`。
4. 安裝網頁依賴：在 `studio/` 執行 `npm ci`，完成後回到根目錄。這一步使用的Node版本也需相容。
5. 依模型清單放入需要的權重，建立對應生成環境。不是每一種模型都必須安裝。
6. 檢查各安裝腳本的來源路徑；部分腳本仍以原電腦既有模型位置為預設，需要依環境調整。
7. 按各模型文件完成校驗與實際生成驗證，再執行 `start.bat`。

生成環境可由 `tools/setup-generation.bat` 建立，但它**不會安裝系統CUDA PyTorch，也不會自動下載完整SDXL checkpoint**。目前該環境使用 `--system-site-packages`，仍會共用基礎Python套件；MiniMax Music另有隔離環境。

### 安裝與輔助工具

| 工具／腳本 | 用途 | 說明 |
| --- | --- | --- |
| `tools/start-simple.bat` | 精簡聊天介面 | 與完整工作台擇一啟動 |
| `tools/setup-generation.bat` | 建立／修復基本生成套件 | 需先有Python 3.12與CUDA PyTorch |
| `tools/setup-minimax.bat` | 準備MiniMax Music 3 | 包含下載續傳、校驗與短音樂生成驗證 |
| `tools/setup-h3.bat` | 準備MiniMax H3 | 需先有生成環境；模型來源與轉換見H3文件 |
| `native/setup_qwen_image.py` | 準備Qwen Image 2.1與sd.cpp | 優先使用既有權重，缺少檔案時依固定來源下載 |
| `native/setup_reference.py` | 準備IP-Adapter | 檢查並按需調整既有模型來源 |
| `native/setup_wan.py` | 準備Wan模型 | 包含本機權重轉換，來源路徑需自行確認 |

不同腳本的下載與驗證行為不完全相同，請先閱讀相對應文件。**檔案存在或校驗通過，不等於該功能已在新硬體上生成成功。** 部分選項需要實際生成後建立驗證標記才會啟用，請勿手動偽造標記。

<a id="models"></a>

## 模型放置與選擇

模型放在專案的 `models/` 目錄；語言模型可自動加入選單，也可用清單自訂名稱與視覺投影檔。

| 位置 | 內容 |
| --- | --- |
| `models/catalog.json` | 語言／視覺模型的顯示名稱、ID與相對檔案路徑 |
| `models/*.gguf` | 語言模型；視覺模型另需對應的mmproj檔 |
| `models/generation/catalog.json` | 生成模型清單 |
| `models/generation/qwen-image-2.1/` | Qwen圖片模型、文字編碼器與VAE |
| `models/generation/sdxl-turbo/` | SDXL Turbo checkpoint與配置 |
| `models/generation/ip-adapter/` | 單張參考圖用的adapter與影像編碼器 |
| `models/generation/minimax-h3/` | H3主模型、文字編碼器、影片／音訊VAE與Turbo LoRA |
| `models/generation/wan-1.3b/`、`wan-i2v-14b/` | Wan文生與圖生影片模型 |
| `models/generation/heartmula/` | HeartMuLa與HeartCodec |
| `models/generation/minimax-music3/` | MiniMax音樂模型 |
| `models/generation/upscale/` | AI超解析實驗權重 |

### 自己加入聊天模型：放入檔案後重新整理

1. 取得目前llama.cpp支援的完整GGUF語言模型。
2. 將檔案放入 `models/`，或自己建立的子資料夾，例如 `models/my-models/example-Q4_K_M.gguf`。
3. 在網頁上方按「重新整理模型清單」（↻），即可在模型選單選擇新檔案；不需要重啟服務，也不必手動修改catalog。
4. 預設顯示檔名，選擇後第一次聊天才載入模型。

掃描只讀取檔案資訊與有限的GGUF中繼資料，不會為了列出選單就載入整個權重。`models/generation/`、名稱含mmproj／projector的檔案及可辨識的CLIP投影檔不會當成聊天模型；不完整或無法辨識的GGUF檔頭也不會加入。

分片GGUF請保留原本 `-00001-of-00002.gguf` 等命名，所有分片放在同一資料夾。自動掃描只列第一片，缺少分片時不列出。掃描範圍限制在models目錄內，不會自動遍歷電腦其他磁碟。

### 自訂名稱與視覺模型

`models/catalog.json` 是選用的自訂清單。既有ID與顯示名稱優先保留，同一檔案不會因自動掃描重複出現。新增項目範例：

```json
[
  {
    "id": "my-local-model",
    "label": "我的本機模型",
    "model": "my-models/example-Q4_K_M.gguf"
  }
]
```

請將項目加進既有陣列，不必覆蓋其他模型。`model` 是相對於models目錄的路徑；想換顯示名稱時調整 `label`，再按重新整理。

視覺模型需要明確配對相容投影檔，例如在該項目加入：

```json
"projector": "my-models/example-mmproj.gguf"
```

不會自動猜測模型與投影檔的配對。若投影檔缺少，該模型仍可列為文字模型，但不會宣告視覺能力。「本機模型」清單也會同步顯示自動找到的模型。

**出現在選單只表示已找到檔案，不代表架構、聊天模板、投影檔或硬體相容性已通過推論驗證。** 如果載入失敗，請檢查llama.cpp版本、模型下載完整性、顯存及 `engine.log`。

### 圖片、影片和音樂模型

這些模型需要相容的推論架構、編碼器、VAE／解碼器與工作流程。不能僅把任意checkpoint放入資料夾，或只修改 `models/generation/catalog.json`，就保證能在生成選單使用。

目前生成選單仍由已接入的後端與安裝／驗證狀態決定，請依各模型文件準備。尚未提供通用生成模型匯入器、模型搜尋、自動下載、刪除或任意格式轉換介面。

<a id="usage"></a>

## 操作方式

### 面對面語音與攝影機

上方的「面對面」提供文字修正、按住說話、連續對話與單張畫面提問。可停止正在執行的語音工作；設備授權逾時會恢復操作。語音模型仍依賴本機既有環境，實體收音與追蹤需在一般瀏覽器確認。操作、隱私及測試限制見[面對面說明](studio/FACE-TO-FACE.md)。

### 聊天與圖片問答

左側建立或選擇對話，上方選擇語言模型。按Enter送出，Shift＋Enter換行。回覆會邊寫邊顯示，按「停止」可以中斷，已寫出的內容會保留；每則回覆和程式碼區塊都有「複製」。還沒送出的文字和附件會留在原本的對話，重新整理頁面後文字仍在，附件需重新加入。圖片問答需選擇支援視覺的模型並附上圖片。

聊天與生成共用同一張顯示卡；生成期間不能聊天，聊天頁會顯示提醒，可等它完成或到「作品庫」停止生成。第一次回覆通常包含模型載入時間，不能直接當作後續每次回覆的速度。

### 生成圖片與編輯圖片

1. 到「創作」選「圖片」，描述想要的畫面。
2. 選擇品質；需要指令式修改時，優先使用「細緻」（Qwen Image 2.1）。
3. 要修改現有圖片時加入一張參考圖，描述要改的內容和要保留的特徵。
4. 確認尺寸、種子與參考圖後再生成。

圖片結果可下載、帶入這次設定，或按「以這張圖繼續編輯」。例如：

> 一隻穿黃色雨衣的虎斑貓，坐在歐洲咖啡店窗邊，溫暖的日式動畫插畫風格。
>
> 只把貓咪的黃色雨衣改成藍色，保留同一隻貓、咖啡杯、背景和構圖。

SDXL img2img和IP-Adapter著重重新生成與外觀參考，不等於Qwen的單圖指令編輯，也不能保證精準保留人物。

### 生成影片

1. 到「創作」選「影片」；加入參考圖就會用圖片生成影片。
2. 選擇品質（MiniMax H3；Wan可在進階設定開啟）。H3可選原始20步與已驗證的Turbo 8步。
3. 設定比例、秒數與種子。圖片生成影片還需加入圖片。
4. 提示詞描述主體、動作、場景和鏡頭；先用短片與簡單動作確認效果。
5. 等待任務完成，再於「作品庫」播放、下載及帶回設定；不想等可按「停止生成」，進度不會保留。

例如：

```text
A tabby cat walks slowly along a European cobblestone street.
A low side-tracking camera follows the cat in one continuous shot.
Soft daylight, consistent fur pattern, gentle outdoor ambience, no speech.
```

相同權重、提示詞與種子，也可能因解析度、排程、引擎與運算精度不同而改變構圖及動作，不保證跨執行環境逐影格一致。

### 生成音樂

選擇「音樂生成」，在主輸入框寫曲風、樂器與氛圍，歌詞放在獨立欄位，接著選模型與長度。

HeartMuLa留白歌詞會使用 `[Instrumental]`；MiniMax則保留空白歌詞。兩者都不能保證完全沒有人聲。解碼移到CPU時可能需要數分鐘，請查看任務階段，不要因為暫時沒有聲音就重複送出。

MiniMax的5–300秒是參數允許範圍，不代表在10GB顯卡上完整測過所有長度；目前短片段技術測試成功，長片速度與聽感仍需實測。

#### 提示詞範例：深夜雨聲 Lo-fi

如果只寫「放鬆的鋼琴音樂」，模型需要自行決定節奏、樂器、人聲與曲子的走向。可以先寫清楚三件事：

- **整體方向**：曲風、速度、情緒，以及想要的錄音質感。
- **人聲**：要不要人聲、唱法、音量，以及哪些段落留白。
- **編曲**：主要樂器如何分工，以及前奏、主段、間奏和尾奏如何變化。

以下是專案作者試聽後覺得效果不錯的範例。可整段貼到「音樂生成」的主輸入框。如果要唱指定的歌詞，請把歌詞另外填到歌詞欄。

```text
Global Metadata: Lo-fi hip-hop, chillhop. 78 BPM, D flat major, major scale with jazzy extensions. Laid-back and dreamy throughout, a gentle warm drift with a subtle late-night glow that deepens in the middle and dissolves softly at the end. Studying, raining-outside, headphones-on late-night listening. Bedroom production: muddy warm texture, heavy vinyl crackle, tape hiss and wow-flutter pitch wobble, low-passed dusty mix, soft-clipped drums, everything slightly detuned and cozy.

Vocal Details: Soft androgynous vocal, hushed half-sung half-spoken delivery, sitting low in the mix like another instrument, lazy behind-the-beat phrasing, gentle breathy timbre. Sparse murmured double-tracked harmonies, occasional wordless "mmm" and "ooh" hums drenched in tape delay and warm spring reverb. Long stretches with no vocals at all.

Arrangement: Dusty boom-bap drums with a soft thumping kick, cracked snare with lazy swing, brushed hi-hats, low round sub bass. Warm Rhodes piano chords with slow chorus wobble as the harmonic bed, mellow jazzy guitar licks answering the vocal lines, constant vinyl crackle as texture. Intro: rain and vinyl noise, solo Rhodes chords fading in, drums slipping in halfway. Verses: minimal — drums, bass, Rhodes, soft guitar fills between lines. Instrumental sections: guitar and Rhodes trade relaxed jazzy phrases over the beat, occasional muted trumpet ghost notes far in the background. Bridge: drums drop away to rain, crackle, and floating detuned Rhodes, then the beat eases back in. Outro: elements fade one by one until only vinyl crackle and a last unresolved Rhodes chord remain.
```

想改成自己的曲子，可以保留這三段結構，再換掉節奏、主奏樂器或尾奏。測試很短的片段時，先指定一兩個主要段落，讓提示詞符合要生成的長度。BPM、調性和尾奏都是用來引導模型的描述，實際結果可能隨模型、長度與種子而變化。

### 音樂收尾

在音樂生成設定的「收尾處理」選擇保留原始結尾（預設），或末段8／12秒淡出。淡出會漸弱音量至靜音，保留原始WAV；短片最多處理末四分之一，不延長總片長。它能避免突然切斷，但不是模型重新編曲，也不能保證旋律與和聲已自然收束。更明確的結尾描述可嘗試引導模型，本機測試仍可能到長度上限才停止。詳見[音樂說明](native/MUSIC.md)。

### 任務、作品與配方

「作品庫」可依類型和提示詞查找全部作品，也能刪除單件作品；刪除會連同設定和 `generated/` 裡的原始檔一起移除，無法復原。刪除對話時，裡面的作品也會從作品庫移除。帶入既有作品設定時，會恢復模型、提示詞、種子與相關參考圖。修改模型或畫質後，請確認介面顯示的是目前設定，避免誤以為仍在重現原作品。

<a id="video-quality"></a>

## 影片畫質、顯存與放大輸出

### 三種解析度概念

| 選項 | 實際做法 | 狀態 |
| --- | --- | --- |
| 標準H3生成 | 例如16:9的512×288 | 正式介面可用，預設畫質 |
| 480p原生生成 | 模型直接生成864×480 | 限原始20步、16:9文生影片，設定1–3秒；實測3秒 |
| 720p／1080p CPU放大 | 先生成480p，再以Lanczos輸出1280×720／1920×1080 | 正式介面可選，不會憑空補回缺失細節 |
| 720p AI超解析 | Real-ESRGAN ×2逐格處理，再縮至720p | 獨立實驗；尚未接入正式網頁選單 |

**正式高解析輸出操作：**文字生成影片 → MiniMax H3 → 原始20步 → 影片畫質480p → 輸出解析度720p或1080p。

此流程在生成完成、生成引擎退出後才放大，不讓高解析輸出增加生成階段的GPU顯存峰值。原480p影片以 `<id>.source.mp4` 保留在 `generated/output/`，最終 `<id>.mp4` 是指定解析度的結果。輸出採H264 medium／CRF18並保留音軌。

### 片長與顯存限制

H3依模型規格對齊影格，設定秒數不一定等於實際秒數：

| 設定秒數 | 影格數／24 FPS | 實際影片長度 |
| --- | --- | --- |
| 1秒 | 39 | 約1.625秒 |
| 2秒 | 56 | 約2.333秒 |
| 3秒 | 73 | 約3.042秒 |

圖生影片目前只開放設定1秒。音軌與封裝顯示的長度可能略有差異。

在RTX 3080 10GB上，10秒高解析測試的864×480、736×416與672×384均顯存不足，因此未開放這些組合。曾成功生成512×288的約10秒驗證片，但**不是目前網頁的一般片長支援承諾**。

目前已採CPU卸載、磁碟映射、權重搬移與VAE分塊；它們能降低部分記憶體需求，無法保證任意解析度與片長都能跑。增加虛擬記憶體不會直接增加GPU顯存。尚未實作自動片段延伸與長片拼接。

### AI超解析實驗

現有貓咪短片測試中，AI版的毛髮與建築邊緣較清楚，腳部動態模糊仍存在。純AI版可能加強紋理與銳化感，另有50% AI／50%一般放大的柔和候選版。

逐格模型沒有跨影格約束，細微閃爍與長片時間一致性仍需更多場景確認。它不是真實細節還原保證，也尚未測試AI 1080p輸出。重跑方式與權重校驗見 [AI超解析實驗說明](native/experiments/README.md)。

<a id="validation"></a>

## 實機效能與驗證

以下是同一台RTX 3080 10GB、32GB RAM電腦的**特定測試**，包含不同提示詞、解析度與計時範圍，僅供估算等待時間，不能當成跨模型速度排名。

| 項目 | 特定測試結果 |
| --- | --- |
| Qwen Image 2.1 | 1024×1024、25步約49秒；完整API文生圖測試約40秒 |
| H3原始20步、約3秒 | 相同貓咪比較中，512×288約262秒，864×480約375秒 |
| H3 Turbo文生短片 | 512×288、73影格，完整API約215秒 |
| H3原始圖生影片 | 384×384、39影格，完整API約247秒 |
| Wan I2V 14B NF4 | 設定1秒，完整API約380秒 |
| HeartMuLa | 約10秒音訊，完整工作台流程約281秒 |
| MiniMax Music 3 | 約5秒音訊，載入加生成約292秒 |
| CPU放大到720p／1080p | 同一段約3秒來源，額外轉檔約2.3／5.0秒，不含模型生成 |
| AI超解析實驗到720p | 約3秒來源，約38秒，含載入、純AI與柔和兩版編碼及解碼檢查，不含H3生成 |

已實測的流程包括生成、檔案解碼、作品保存、配方、附件／Range播放及部分瀏覽器操作。部分路由測試使用已生成影片與替身佇列，並未重新執行GPU推論；不能將它們計成新的模型生成測試。

同樣地，影片可播放、音訊非靜音、或編碼與分塊誤差較小，都不能單獨證明畫面自然、旋律好聽或完全無閃爍。詳細測試條件分別記錄在各模型文件。

<a id="structure"></a>

## 專案結構與服務

```text
LocalMuse/
├─ start.bat                  日常啟動入口
├─ studio_launcher.py         啟動工作台、協定轉接與生成服務
├─ app.py                     llama.cpp模型管理及精簡介面
├─ studio/                    Node後端與完整網頁介面
│  ├─ public/                 前端HTML、CSS與JavaScript
│  ├─ data/                   本機SQLite、附件相關資料（不入Git）
│  └─ node_modules/           網頁依賴（不入Git）
├─ native/                    獨立生成服務、模型worker、安裝腳本
│  ├─ tests/                  Python測試
│  ├─ experiments/            AI超解析等未接入正式UI的實驗
│  └─ vendor/                 使用的第三方原始碼與授權文件
├─ models/                    語言／生成模型與清單（權重不入Git）
├─ runtime/                   執行檔與Python環境（不入Git）
├─ generated/                 任務、參考圖與生成輸出（不入Git）
├─ tools/                     安裝及輔助啟動工具
└─ work/                      本機測試、暫存與續作記錄（不入Git）
```

| 連接埠 | 服務 |
| --- | --- |
| 8787 | 瀏覽器使用的完整工作台 |
| 8788 | 專案協定轉接層，將舊介面請求交給llama.cpp |
| 8091 | llama.cpp模型推論服務，使用模型時啟動 |
| 8789 | 專案生成服務，管理佇列與獨立worker |

部分程式名稱與環境變數沿用早期介面相容層；目前由啟動器連接本機模型轉接層與專案生成服務。

本專案以單人本機使用為前提。沒有為多人帳號、遠端共用或公開網路部署提供完整設定流程。

<a id="backup"></a>

## 資料備份與Git

| 位置 | 建議用途 |
| --- | --- |
| `studio/data/` | 對話及附件資料，包含 `chat.sqlite`；先關閉服務再整份備份 |
| `generated/jobs/` | 任務、生成設定、進度與執行日誌 |
| `generated/input/` | 生成用參考圖片 |
| `generated/output/` | 生成檔案及保留的來源影片 |
| `models/` | 模型另行備份；Git只保存允許納入的清單、配置與來源資料 |
| `runtime/` | 若希望保留目前可執行環境，需另外備份 |

**Git備份程式碼，不等於備份整套可執行環境與私人作品。** `.gitignore`排除權重、執行環境、資料庫所在資料夾、生成作品與本機測試資料。提交前仍應檢查新增檔案，避免把私人內容放進未排除的位置。

帳號模式轉為單人模式前的資料庫備份，若仍存在，位於 `studio/data/before-single-user.sqlite`。更多恢復與版本管理說明見 [Git與備份](GIT-GUIDE.md)。

<a id="faq"></a>

## 常見問題

### 顯示「連接埠8787／8091已使用」

通常是舊服務仍在執行。先找到原啟動主控台，等待任務完成後按Ctrl+C，再重新啟動；不要同時雙擊多個啟動入口。8787是網頁工作台，8091是llama.cpp，不是兩個可互相替代的網址。

### 網頁開不起來

確認啟動主控台仍在執行，網址是 `http://127.0.0.1:8787/`。若主控台出現缺少Python、Node、模型或套件的錯誤，先處理該錯誤；只有開啟瀏覽器並不會自動啟動服務。

### 模型沒有出現在選單，或選項不能選

聊天GGUF請放在models目錄內並按↻重新整理；確認檔案完整、不是投影檔，分片模型也需全部到齊。自訂項目請檢查catalog路徑，視覺模型需要明確設定對應mmproj。生成模型還需完整權重、對應引擎與驗證狀態。安裝工具不一定會建立實際生成驗證標記，詳見各模型文件。

### 為什麼第一次生成比較慢？

需要載入大模型、搬移CPU／GPU權重與準備引擎。低顯存模式可能以較長時間換取可執行性；首次載入、模型切換與CPU解碼都會影響等待時間。

### 已選1080p，為什麼細節還是模糊？

正式介面目前是480p生成後做CPU放大。輸出像素數增加，不會自動修復原片模糊、錯誤肢體或缺失紋理。AI超解析仍是獨立實驗，原生720p／1080p生成尚未開放。

### 使用相同模型，結果為什麼仍會不一樣？

模型之外，文字編碼、採樣器、排程、步數、精度、亂數、解析度與LoRA開關也會影響輸出。即使盡量對齊設定，不同引擎也不保證逐像素一致。

### 可以完全離線嗎？

已備妥模型、套件與執行檔後，主要聊天與生成推論在本機執行。初次下載、套件安裝、環境修復及部分可選功能仍可能需要網路，不能把Git clone視為完整離線安裝包。

<a id="development"></a>

## 測試與延伸文件

已準備runtime後，可在專案根目錄執行：

```powershell
./runtime/generation-env/Scripts/python.exe -m unittest discover -s native/tests
./runtime/node/node.exe --test studio/image-prompt.test.js
./runtime/node/node.exe --check studio/public/app.js
```

Python測試包含模型自動掃描、catalog優先、分片完整性及路徑限制；Node另有3項提示詞測試。這些測試不等同重新生成所有媒體；完整GPU測試需另外準備模型與時間，也不能用單元測試代替視覺／聽感評估。

| 文件 | 內容 |
| --- | --- |
| [獨立生成引擎](NATIVE-GENERATION.md) | 共用環境、佇列與生成架構 |
| [Qwen Image 2.1](native/QWEN-IMAGE.md) | 原圖片模型、單圖編輯、安裝與效能 |
| [圖生圖與參考圖](native/REFERENCE.md) | SDXL img2img與IP-Adapter的差別 |
| [MiniMax H3](native/H3.md) | 原影片模型、20／8步、權重轉換、畫質與限制 |
| [Wan影片](native/WAN.md) | Wan文生與圖生影片 |
| [HeartMuLa音樂](native/MUSIC.md) | 音樂、歌詞、音訊解碼 |
| [MiniMax Music 3](native/MINIMAX.md) | 獨立環境、模型下載及短音樂驗證 |
| [AI超解析實驗](native/experiments/README.md) | 可重跑的720p候選比較與時序限制 |
| [工具說明](tools/README.md) | 輔助批次檔 |
| [Git與備份](GIT-GUIDE.md) | 程式版本與私人資料的分別備份 |

第三方程式的授權文件隨其原始碼保存在 `native/vendor/` 等對應位置；模型來源、版本與校驗資訊見各manifest或provenance。模型權重不隨此版本庫散布。

圖片生成結果亦支援 [AI 超解析](native/IMAGE-UPSCALING.md)：2× 或長邊 3840 的 4K 輸出，保留原圖。
