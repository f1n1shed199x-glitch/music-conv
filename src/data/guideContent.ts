import type { WorkflowStep } from '../types/music';

export const ASSETS = {
  step1InsertCd: '/src/assets/images/guide_step1_insert_cd_1795997338929.jpg',
  step2MatchMusic: '/src/assets/images/guide_step2_match_music_1795997339684.jpg',
  step3SaveFolder: '/src/assets/images/guide_step3_save_folder_1795997340084.jpg',
  archivalCdHero: '/src/assets/images/archival_cd_hero_1795997341601.jpg',
} as const;

export interface StepGuideInfo {
  step: WorkflowStep;
  title: string;
  image: string;
  imageAlt: string;
  summary: string;
  checklist: string[];
  voiceScript: string;
}

export const STEP_GUIDES: Record<WorkflowStep, StepGuideInfo> = {
  1: {
    step: 1,
    title: '第 1 步图示：放入并选择光盘',
    image: ASSETS.step1InsertCd,
    imageAlt: '双手轻拿银色音乐光盘边缘，放入桌面的外接光驱托盘中',
    summary: '先把音乐光盘放进电脑光驱，等几秒钟后，点左边深色大按钮选中光盘或音乐文件夹。',
    checklist: [
      '拿光盘时轻拿边缘，印有图案的一面朝上放进光驱。',
      '在弹出的窗口里，选中您的光盘或存放歌曲的文件夹。',
      '手头没有光盘时，可点下方示例光盘体验，或切换顶部“搜歌下载”直接网上搜歌。',
    ],
    voiceScript:
      '现在是第一步，读取光盘。请把您的音乐光盘图案朝上放进光驱，然后点击左边最大的深色按钮，选择您的光盘或音乐文件夹。如果没有光盘，也可以点击下方的示例光盘体验。',
  },
  2: {
    step: 2,
    title: '第 2 步图示：核对自动找到的歌名',
    image: ASSETS.step2MatchMusic,
    imageAlt: '银色音乐光盘与曲目乐谱、典藏音乐目录摆放在温暖的桌面上',
    summary: '软件会自动上网查找这张唱片的专辑名、演唱者和每一首歌的名字，您只需看一看对不对。',
    checklist: [
      '如果歌名已经自动填好，直接点底部的深色大按钮进入下一步。',
      '想换其他版本或重新查找，在搜索框里打字点“联网查找”即可。',
      '每首歌旁边都有“试听”和“改名”按钮，想改哪首点哪首。',
    ],
    voiceScript:
      '现在是第二步，自动匹配歌名。软件已经为您连接网上音乐资料库查找专辑和歌名。您可以点击试听听一听，确认无误后点击底部按钮去保存文件。',
  },
  3: {
    step: 3,
    title: '第 3 步图示：一键转为无损或 MP3',
    image: ASSETS.step3SaveFolder,
    imageAlt: '银色金属U盘、亚麻布珍藏文件夹与经典头戴式耳机摆放在明亮的木桌上',
    summary: '可选 FLAC 无损、WAV 原声无损或 MP3 高音质，点一下大按钮就能全部按顺序命名保存。',
    checklist: [
      '点“开始一键转换文件”，等待进度条走到百分之百。',
      '转好后，点“打包下载整张专辑”或“直接存入文件夹”，歌曲就会按顺序排好。',
      '存好的音乐可以拷进 U 盘、手机，或留在电脑里随时重温。',
    ],
    voiceScript:
      '现在是第三步，保存音频文件。您可以选择无损 FLAC、原声 WAV 或通用 MP3 格式。点击开始一键转换，完成后即可一键打包下载或存入文件夹。',
  },
};

export interface SeniorFaqItem {
  id: string;
  question: string;
  answer: string;
}

export const SENIOR_FAQ_LIST: SeniorFaqItem[] = [
  {
    id: 'format-choice',
    question: 'FLAC 无损、WAV 原声无损、MP3 三个格式，我该选哪一个？',
    answer:
      '追求原版 CD 音质且希望自动带歌名信息，选“FLAC 无损格式”；如果要拷进年代较老的客厅音响或车载 U 盘，选“WAV 原声无损”；如果希望文件体积小、手机和各类小音箱都能装下更多歌，选“MP3 高音质 (320k)”。',
  },
  {
    id: 'online-search-download',
    question: '“搜歌下载”功能搜出来的是完整歌曲吗？支持用歌词找歌吗？',
    answer:
      '是的。软件会默认全网自动检索完整可提取音轨（不含 30 秒短试听），同时支持按曲名、作者或模糊歌词查歌——记不清歌名时直接输入一两句歌词即可自动识别原曲。您可以先点“试听”，再一键提取并转为真无损 FLAC、原声 WAV 或 320k MP3 保存。',
  },
  {
    id: 'will-it-damage-cd',
    question: '转存的时候，会把我的原版光盘擦掉或弄坏吗？',
    answer:
      '绝对不会。转存只是读取光盘里的声音复制一份到电脑中，原版音乐光盘不会有任何改动，更不会被擦除，请完全放心。',
  },
  {
    id: 'windows-cda',
    question: '为什么在 Windows 电脑里打开光盘只看到很小的 .cda 文件？',
    answer:
      '在 Windows 电脑里，.cda 只是每首歌的快捷入口（44 字节），不含声音数据。只需打开 Windows 自带的“媒体播放器 (Windows Media Player)”，在“翻录设置 → 格式”选 WAV（无损）翻录 CD 后，再把得到的文件夹选进本软件，即可自动联网命名并转存。',
  },
  {
    id: 'not-found-metadata',
    question: '老唱片或戏曲盘在网上查不到歌名怎么办？',
    answer:
      '可以在第二步的搜索框里换个简短的歌手名或剧目名再查一次；也可以直接点每首歌旁边的“改名”大按钮手动输入您熟悉的名字，照样可以一键保存为无损或 MP3 文件。',
  },
  {
    id: 'how-to-copy-usb',
    question: '保存好之后，怎么放到 U 盘或手机里听？',
    answer:
      '点击“直接存入电脑文件夹 / U 盘”（或在下载的压缩包上右键点“全部解压缩”），就能得到一个按“歌手 - 专辑名”整理好的文件夹，里面每首歌都按顺序排好，直接拖进 U 盘或手机即可播放。',
  },
];
