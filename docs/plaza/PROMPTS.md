# Q 版廣場：生圖提示詞（橫式版）

取自 2026-12-25 的交接文件，場景改成遊戲現在的橫式畫面（844 × 390）。角色的提示詞沒有改。
如果 Jimmy 決定做直式，場景那一段換回交接文件原本的版本。

## 原創規則（照交接文件）
- 參考圖只用來理解畫風與完成度，不照描、不去背使用、不當生圖的輸入圖。
- 提示詞不寫任何遊戲、作品或畫師的名稱。
- 角色不對應史實人物，避開容易聯想到特定人物的招牌裝扮。
- 每張圖都在 `docs/plaza/ART-LOG.md` 記下工具、提示詞、日期與手動修改。

## 尺寸
| 素材 | 尺寸 | 背景 |
|---|---|---|
| 角色 | 高 1024 px 以上，全身、置中、腳底貼齊圖的下緣 | 純洋紅 `#FF00FF` |
| 廣場定調圖 | 約 2.2：1 的橫圖（例如 2816 × 1280） | 不透明 |
| 天空、大殿 | 高 1170 px、寬 2900 px 以上 | 天空不透明；大殿去背 |
| 地面、中景（噴泉、樹、燈籠柱） | 高 1170 px、寬 3000 px 以上 | 地面不透明；中景去背 |
| 前景（花叢、桃花枝） | 高 1170 px、寬 3400 px 以上 | 去背 |

- 畫面是 844 × 390，圖照 3 倍出；寬度多出來的部分留給左右拖曳，重要的東西放在中間 2532 px 以內。
- 工具產不出這個尺寸時先產小的再放大，並在紀錄裡寫放大方式。
- 上線前轉成 WebP，整個場景下載量目標 8 MB 以內。

## 第一階段要產的圖
1. 大耳基準圖（正面站姿、平常表情）2～4 張候選
2. 廣場定調圖 2 張候選

## 畫風定案：照「藍爵」那隻貓（Jimmy 2026-12-25）
Jimmy 指定用他之前產的喵國「藍爵」（`src/assets/photo/lanjue-body.webp`，Uni Dream 產）當畫風參考。
那張圖是 Jimmy 自己的圖，可以直接當參考圖（風格參考）丟給產圖工具。它的特徵：
- 約兩頭身，頭非常大非常圓，身體矮胖，手腳短短的
- 柔和的立體感上色（像噴槍或 3D 公仔），沒有明顯的黑色描線
- 又大又亮的眼睛，眼裡有高光；表情簡單
- 衣服簡單：一件上衣加金邊、一個金色配件；保留動物的身體與腳，不穿鞋

所以下面交接文件原本的「共用風格」（描線、賽璐璐上色、細緻盔甲）改用這一段：

```text
Original cute chibi mascot character, anthropomorphic dog, full body, front view, standing on two legs, about 2 heads tall, very large round head, short chubby body, short limbs, small paws, big glossy eyes with highlights. Soft smooth 3D-like airbrushed shading, rounded forms, no harsh outlines, gentle rim light, bright even studio lighting. Simple ancient Chinese inspired costume with gold trim, one signature accessory, bare animal paws, original design. Single character, centered, whole body visible including ears, tail and feet. Solid flat magenta background #FF00FF, no cast shadow, no text, no logo, no watermark.
```

大耳（藍爵畫風版，服裝簡化成一眼認得出來的幾樣）：

```text
Shiba Inu with orange and cream fur, upright ears slightly larger than usual, curled tail, cream cheeks and belly, warm gentle smile. Jade green short tunic with gold trim, short orange-red cape, a small green pennant with a paw print on his back. Friendly team leader, relaxed standing pose, arms at his sides.
```

其餘四隻等大耳定案後，照同樣方式把下面的服裝簡化。

## 交接文件原本的共用風格（描線版，備用）
```text
Original chibi game character, anthropomorphic dog warrior, full body, front view, standing on two legs, about 2.3 heads tall, very large head, short limbs, big glossy expressive eyes. High-quality anime mobile game illustration, clean line art, soft cel shading, rich hand-painted fabric patterns and gold trim, bright daylight from upper left, crisp details. Ancient Chinese Three Kingdoms inspired fantasy costume, original design. Single character, centered, whole body visible including ears, feet and equipment. Solid flat magenta background #FF00FF, no cast shadow, no text, no logo, no watermark.
```

## 大耳（基準圖：平常站姿，手放下）
```text
Shiba Inu with orange and cream fur, upright ears slightly larger than usual, curled tail, warm gentle smile. Jade green lamellar armor with gold trim, cream inner collar, short orange-red cape, two small green pennants with a paw print on his back, brown boots. Friendly team leader, relaxed neutral standing pose, arms at his sides.
```
基準圖選定後，再以它當參考圖產：同姿勢閉眼、同姿勢開心笑眼、招呼動作（one paw raised in a greeting, tail wagging）。閉眼圖只改眼睛，其他位置不能移動。

## 黑旋
```text
Black Labrador with glossy charcoal fur, floppy ears, amber eyes, big confident grin with small fangs. Heavy iron shoulder armor with short blunt spikes, red headband with trailing ends, crimson cape, dark tunic, iron bracers. A giant bone-shaped hammer strapped on his back. Energetic brawler pose, one fist forward.
```

## 長鬚
```text
Afghan Hound with long silky golden cream fur flowing from the ears and head, slender muzzle, calm half-smile, blue eyes. White lamellar armor with gold trim over a royal blue robe, long blue cape, gold forehead ornament with a blue gem. Holding an upright long spear with a red tassel. Elegant and proud guardian pose.
```

## 小算
```text
Border Collie with black and white fur, white blaze on the face, one ear folded, clever smirk, bright blue eyes, fluffy tail with white tip. Light blue and white scholar robe with wide sleeves and gold trim, small navy cap with a jade ornament. Holding a wooden abacus in front of him. Playful strategist pose.
```

## 阿白
```text
Samoyed with extremely fluffy pure white fur, small rounded ears, big fluffy curled tail, open-mouth happy smile with tongue slightly out. Orange-red short jacket with white fur trim and gold clasps, red collar with a large golden bell, small pink flower beside one ear. Holding a big steamed bun with both paws. Cheerful, lucky, food-loving.
```

## 廣場定調圖（橫式）
```text
Grand plaza of an ancient Chinese fantasy city, wide horizontal composition for a landscape mobile game, aspect ratio about 2.2:1, eye-level view. Center: a white stone fountain with a golden guardian dog statue. Behind it: wide marble stairs leading to a two-tier palace with curved teal glazed roofs, red pillars and gold ornaments, tall pagodas on both sides. Blooming peach blossom trees, red paper lantern posts, blue banners with a gold paw print, flower beds. Polished stone floor with a large paw print inlay, soft steady reflections, no sparkles or glitter. Bright blue sky, white clouds, distant green mountains. High-quality anime game background art, soft painterly shading, vivid but harmonious colors. Wide empty open floor across the lower 40 percent of the image for characters. No characters, no text, no logo.
```
定調圖確認後，再逐層產天空、大殿、地面、中景、前景。匾額上的「汪國志」由程式寫，不讓生圖工具寫中文字。
