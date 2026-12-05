import type { PlayerBaseStats, PlayerStatKey } from '../types';

export type AgeStandardGroup = 'U8' | 'U10' | 'U12' | 'U14';

export interface AbilityLevelOption {
  id: 'starter' | 'developing' | 'standard' | 'core' | 'elite';
  label: string;
  score: number;
  metric: string;
  detail: string;
}

export interface AbilityMetricInputConfig {
  label: string;
  unit: string;
  placeholder: string;
  min: number;
  max: number;
  step: number;
  lowerIsBetter?: boolean;
  /** Breakpoints mapping raw measurement to [50, 62, 72, 82, 90] score anchors */
  anchors: readonly [number, number, number, number, number];
}

export interface AbilityCriterion {
  key: PlayerStatKey;
  label: string;
  enLabel: string;
  testMethod: string;
  equipmentHint: string;
  levels: readonly [
    AbilityLevelOption,
    AbilityLevelOption,
    AbilityLevelOption,
    AbilityLevelOption,
    AbilityLevelOption,
  ];
  metricInput: AbilityMetricInputConfig;
}

export interface AgeGroupStandardProfile {
  group: AgeStandardGroup;
  title: string;
  ageRangeLabel: string;
  referenceNote: string;
  benchmarkScore: number;
  criteria: Record<PlayerStatKey, AbilityCriterion>;
}

export const AGE_BENCHMARK_SCORE = 72;

export const AGE_GROUP_LABELS: Record<
  AgeStandardGroup,
  { short: string; ages: string }
> = {
  U8: { short: 'U8', ages: '6–8岁' },
  U10: { short: 'U10', ages: '9–10岁' },
  U12: { short: 'U12', ages: '11–12岁' },
  U14: { short: 'U14', ages: '13–14岁' },
};

export function resolveAgeStandardGroup(
  ageGroup?: string,
  age?: number,
): AgeStandardGroup {
  const normalized = (ageGroup || '').toUpperCase().trim();
  if (
    normalized === 'U8' ||
    normalized === 'U10' ||
    normalized === 'U12' ||
    normalized === 'U14'
  ) {
    return normalized;
  }
  if (typeof age === 'number' && Number.isFinite(age)) {
    if (age <= 8) return 'U8';
    if (age <= 10) return 'U10';
    if (age <= 12) return 'U12';
    return 'U14';
  }
  return 'U10';
}

export const ABILITY_STANDARDS_BY_AGE: Record<
  AgeStandardGroup,
  AgeGroupStandardProfile
> = {
  U8: {
    group: 'U8',
    title: 'U8 少棒启蒙标准',
    ageRangeLabel: '6–8岁 · 乐乐棒 / 抛打阶段',
    referenceNote: '参考 USA Baseball ADM 启蒙标准与少棒测试规范，同龄达标基础分为 72。',
    benchmarkScore: AGE_BENCHMARK_SCORE,
    criteria: {
      contact: {
        key: 'contact',
        label: '打击',
        enLabel: 'CONTACT',
        testMethod: '近距离软抛 10 球扎实击中数',
        equipmentHint: '家长距本垒 4–5 米慢抛 10 球，统计打实飞出内野的球数',
        metricInput: {
          label: '10球扎实击中',
          unit: '球',
          placeholder: '0–10',
          min: 0,
          max: 10,
          step: 1,
          anchors: [2, 4.5, 6.5, 8, 9.5],
        },
        levels: [
          { id: 'starter', label: '入门起步', score: 50, metric: '≤3 球', detail: '刚开始练习挥棒，偶有空挥或擦棒' },
          { id: 'developing', label: '同龄基础', score: 62, metric: '4–5 球', detail: '能跟住慢球，一半左右可打进场内' },
          { id: 'standard', label: '同龄达标', score: 72, metric: '6–7 球', detail: '击球动作完整，多数球打得扎实向前' },
          { id: 'core', label: '队内主力', score: 82, metric: '8 球', detail: '手眼协调出色，平飞球比例高' },
          { id: 'elite', label: '同龄精英', score: 90, metric: '9–10 球', detail: '甜区命中极稳，坏球懂得忍住不挥' },
        ],
      },
      power: {
        key: 'power',
        label: '长打',
        enLabel: 'POWER',
        testMethod: 'Tee / 软抛最远有效击球飞行距离',
        equipmentHint: '步测或球场参照（一垒垒距 18.3 米），看 5 球中最好成绩',
        metricInput: {
          label: '最远飞行距离',
          unit: '米',
          placeholder: '如 26',
          min: 5,
          max: 60,
          step: 1,
          anchors: [12, 19, 27, 35, 42],
        },
        levels: [
          { id: 'starter', label: '入门起步', score: 50, metric: '＜15 米', detail: '球多落在内野前半段，转髋发力未完全带动' },
          { id: 'developing', label: '同龄基础', score: 62, metric: '15–22 米', detail: '可稳定打过垒包线（约 33–38 MPH）' },
          { id: 'standard', label: '同龄达标', score: 72, metric: '23–30 米', detail: '能打出外野草皮滚地或平飞（约 39–43 MPH）' },
          { id: 'core', label: '队内主力', score: 82, metric: '31–38 米', detail: '球速清脆，可稳定穿越外野防线（约 44–48 MPH）' },
          { id: 'elite', label: '同龄精英', score: 90, metric: '39 米+', detail: '具备长打爆发力，深远外野安打（49+ MPH）' },
        ],
      },
      control: {
        key: 'control',
        label: '控球',
        enLabel: 'CONTROL',
        testMethod: '10 米距离 10 球传投进胸口区域',
        equipmentHint: '家长蹲或站于 10 米处当目标，统计无需大幅移动即可接住的球数',
        metricInput: {
          label: '10球命中目标',
          unit: '球',
          placeholder: '0–10',
          min: 0,
          max: 10,
          step: 1,
          anchors: [2.5, 4.5, 6, 7.5, 9],
        },
        levels: [
          { id: 'starter', label: '入门起步', score: 50, metric: '≤3 球', detail: '放球点尚不稳定，高低左右偏差较大' },
          { id: 'developing', label: '同龄基础', score: 62, metric: '4–5 球', detail: '方向感初步建立，近距离能完成传接' },
          { id: 'standard', label: '同龄达标', score: 72, metric: '6 球', detail: '出手路线稳定，多数球能飞向胸口高度' },
          { id: 'core', label: '队内主力', score: 82, metric: '7–8 球', detail: '控球准度高，传球带直线旋转' },
          { id: 'elite', label: '同龄精英', score: 90, metric: '9–10 球', detail: '指哪打哪，具备担任先发投手的潜质' },
        ],
      },
      fielding: {
        key: 'fielding',
        label: '守备',
        enLabel: 'FIELDING',
        testMethod: '10 次中等滚地球稳接 + 准确传一垒',
        equipmentHint: '连续滚出 10 个温和滚地球，稳接且传球到位计 1 次成功',
        metricInput: {
          label: '10球成功接传',
          unit: '球',
          placeholder: '0–10',
          min: 0,
          max: 10,
          step: 1,
          anchors: [2.5, 4.5, 6.5, 8, 9.5],
        },
        levels: [
          { id: 'starter', label: '入门起步', score: 50, metric: '≤3 球', detail: '接球仍有些怕球，重心偏高容易漏球' },
          { id: 'developing', label: '同龄基础', score: 62, metric: '4–5 球', detail: '正前方慢球能双手接稳，传球偶有偏差' },
          { id: 'standard', label: '同龄达标', score: 72, metric: '6–7 球', detail: '懂得压低重心“鳄鱼嘴”双手护球并稳传' },
          { id: 'core', label: '队内主力', score: 82, metric: '8 球', detail: '左右移动脚步积极，接传衔接流畅' },
          { id: 'elite', label: '同龄精英', score: 90, metric: '9–10 球', detail: '几乎零失误，能提前判断弹跳点' },
        ],
      },
      speed: {
        key: 'speed',
        label: '速度',
        enLabel: 'SPEED',
        testMethod: '18.3 米（60ft）本垒冲一垒秒表实测',
        equipmentHint: '家长用手机秒表测 2 次取最快成绩（站立起跑至踏垒）',
        metricInput: {
          label: '跑一垒用时',
          unit: '秒',
          placeholder: '如 4.4',
          min: 2.8,
          max: 7.5,
          step: 0.1,
          lowerIsBetter: true,
          anchors: [5.4, 4.9, 4.4, 3.95, 3.65],
        },
        levels: [
          { id: 'starter', label: '入门起步', score: 50, metric: '＞5.2 秒', detail: '起跑反应偏慢，冲刺摆臂尚未打开' },
          { id: 'developing', label: '同龄基础', score: 62, metric: '4.7–5.2 秒', detail: '跑姿自然，能顺畅完成直线冲刺' },
          { id: 'standard', label: '同龄达标', score: 72, metric: '4.2–4.6 秒', detail: '同龄中上游速度，懂得全力冲过一垒' },
          { id: 'core', label: '队内主力', score: 82, metric: '3.8–4.1 秒', detail: '第一步启动快，内野滚地球常能跑出安全' },
          { id: 'elite', label: '同龄精英', score: 90, metric: '≤3.7 秒', detail: '同龄飞毛腿，具备强盗垒与长跑垒威胁' },
        ],
      },
      stamina: {
        key: 'stamina',
        label: '体能',
        enLabel: 'STAMINA',
        testMethod: '标准平板支撑时长（兼顾训练专注度）',
        equipmentHint: '身体呈直线不塌腰，手机秒表记录单次保持秒数',
        metricInput: {
          label: '平板支撑时长',
          unit: '秒',
          placeholder: '如 50',
          min: 5,
          max: 240,
          step: 5,
          anchors: [20, 35, 52, 72, 95],
        },
        levels: [
          { id: 'starter', label: '入门起步', score: 50, metric: '＜25 秒', detail: '核心力量在起步阶段，训练 15 分钟易分心' },
          { id: 'developing', label: '同龄基础', score: 62, metric: '25–40 秒', detail: '可完成 20–25 分钟常规训练' },
          { id: 'standard', label: '同龄达标', score: 72, metric: '45–60 秒', detail: '核心稳定，可高质量坚持 30 分钟以上训练' },
          { id: 'core', label: '队内主力', score: 82, metric: '65–85 秒', detail: '体能充沛，比赛后半段动作依然标准' },
          { id: 'elite', label: '同龄精英', score: 90, metric: '90 秒+', detail: '核心与耐力出众，整场高强度不掉速' },
        ],
      },
    },
  },
  U10: {
    group: 'U10',
    title: 'U10 少棒标准（9–10岁）',
    ageRangeLabel: '9–10岁 · 46ft 投手丘 / 60ft 垒距',
    referenceNote: '参考 Little League Minor / USA Baseball U10 测试标准，同龄达标基础分为 72。',
    benchmarkScore: AGE_BENCHMARK_SCORE,
    criteria: {
      contact: {
        key: 'contact',
        label: '打击',
        enLabel: 'CONTACT',
        testMethod: '教练慢投（10–12 米）10 球扎实击球数',
        equipmentHint: '连续投出 10 颗好球带慢球，统计扎实平飞或强劲滚地球数',
        metricInput: {
          label: '10球扎实击中',
          unit: '球',
          placeholder: '0–10',
          min: 0,
          max: 10,
          step: 1,
          anchors: [2, 3.5, 5.5, 7.5, 9],
        },
        levels: [
          { id: 'starter', label: '入门起步', score: 50, metric: '≤2 球', detail: '面对来球时机把握不稳，常挥棒过早或过晚' },
          { id: 'developing', label: '同龄基础', score: 62, metric: '3–4 球', detail: '能击中正中好球，但击球质量起伏较大' },
          { id: 'standard', label: '同龄达标', score: 72, metric: '5–6 球', detail: '重心保持稳定，多数好球可扎实打出平飞/强滚' },
          { id: 'core', label: '队内主力', score: 82, metric: '7–8 球', detail: '击球节奏流畅，具备稳定安打输出能力' },
          { id: 'elite', label: '同龄精英', score: 90, metric: '9–10 球', detail: '内外角皆能扎实应对，甚至能有意识打反方向' },
        ],
      },
      power: {
        key: 'power',
        label: '长打',
        enLabel: 'POWER',
        testMethod: '实打最远飞行距离（或出棒初速参考）',
        equipmentHint: 'U10 内野红土外缘约 30 米，外野草皮中段约 42–48 米',
        metricInput: {
          label: '最远飞行距离',
          unit: '米',
          placeholder: '如 40',
          min: 10,
          max: 85,
          step: 1,
          anchors: [22, 30, 40, 50, 58],
        },
        levels: [
          { id: 'starter', label: '入门起步', score: 50, metric: '＜25 米', detail: '以手臂挥棒为主，球很少飞过内野（＜40 MPH）' },
          { id: 'developing', label: '同龄基础', score: 62, metric: '25–35 米', detail: '开始带动下肢转髋，可打进浅外野（41–46 MPH）' },
          { id: 'standard', label: '同龄达标', score: 72, metric: '36–45 米', detail: '发力链顺畅，能稳定打出外野安打（47–52 MPH）' },
          { id: 'core', label: '队内主力', score: 82, metric: '46–55 米', detail: '击球初速强劲，经常打出二垒/三垒长打（53–58 MPH）' },
          { id: 'elite', label: '同龄精英', score: 90, metric: '56 米+', detail: '具备少棒本垒打威力（59+ MPH）' },
        ],
      },
      control: {
        key: 'control',
        label: '控球',
        enLabel: 'CONTROL',
        testMethod: '14 米（46ft）投手丘 10 球进好球带数',
        equipmentHint: '标准 U10 投球距离 14 米投 10 球，统计可判为好球的颗数',
        metricInput: {
          label: '10球进好球带',
          unit: '球',
          placeholder: '0–10',
          min: 0,
          max: 10,
          step: 1,
          anchors: [2, 3.5, 5.5, 7, 8.5],
        },
        levels: [
          { id: 'starter', label: '入门起步', score: 50, metric: '≤2 球', detail: '14 米距离易出现挖地瓜或偏高，需先巩固机制' },
          { id: 'developing', label: '同龄基础', score: 62, metric: '3–4 球', detail: '能投到本垒附近，但连续进好球带不够稳定' },
          { id: 'standard', label: '同龄达标', score: 72, metric: '5–6 球', detail: '具备 50%–60% 好球率，能胜任常规局数投球' },
          { id: 'core', label: '队内主力', score: 82, metric: '7 球', detail: '好球率稳定在 7 成，节奏沉稳不易连续保送' },
          { id: 'elite', label: '同龄精英', score: 90, metric: '8–10 球', detail: '王牌级控球，可按捕手手套高低内外角微调' },
        ],
      },
      fielding: {
        key: 'fielding',
        label: '守备',
        enLabel: 'FIELDING',
        testMethod: '10 次实战滚地/高飞球零失误接传数',
        equipmentHint: '结合内野地滚球与外野高飞球共 10 球，接稳且准传到位计成功',
        metricInput: {
          label: '10球稳接准传',
          unit: '球',
          placeholder: '0–10',
          min: 0,
          max: 10,
          step: 1,
          anchors: [3.5, 5.5, 7, 8.5, 9.5],
        },
        levels: [
          { id: 'starter', label: '入门起步', score: 50, metric: '≤4 球', detail: '遇弹跳变化或高飞球易判断失误' },
          { id: 'developing', label: '同龄基础', score: 62, metric: '5–6 球', detail: '常规正面球较稳，侧向移动接球尚需加强' },
          { id: 'standard', label: '同龄达标', score: 72, metric: '7 球', detail: '准备姿势规范，接球垫步传一垒准确率高' },
          { id: 'core', label: '队内主力', score: 82, metric: '8–9 球', detail: '移动范围大，高飞球与反手滚地球都能稳妥处理' },
          { id: 'elite', label: '同龄精英', score: 90, metric: '9–10 球', detail: '球商极高，接传连贯快速，可镇守游击/中外野核心位' },
        ],
      },
      speed: {
        key: 'speed',
        label: '速度',
        enLabel: 'SPEED',
        testMethod: '18.3 米（60ft）本垒冲一垒秒表实测',
        equipmentHint: 'U10 标准垒距 18.3 米，手机秒表测 2 次取最快成绩',
        metricInput: {
          label: '跑一垒用时',
          unit: '秒',
          placeholder: '如 3.9',
          min: 2.8,
          max: 6.5,
          step: 0.1,
          lowerIsBetter: true,
          anchors: [4.9, 4.45, 3.95, 3.55, 3.25],
        },
        levels: [
          { id: 'starter', label: '入门起步', score: 50, metric: '＞4.7 秒', detail: '步频偏慢，起步蹬地爆发力仍可大幅提升' },
          { id: 'developing', label: '同龄基础', score: 62, metric: '4.2–4.7 秒', detail: '同龄常规跑垒速度，正常完成推进' },
          { id: 'standard', label: '同龄达标', score: 72, metric: '3.8–4.1 秒', detail: '具备良好起跑与加速，能积极抓住暴投进垒' },
          { id: 'core', label: '队内主力', score: 82, metric: '3.4–3.7 秒', detail: '队内快腿，外野空档可轻松跑出二三垒打' },
          { id: 'elite', label: '同龄精英', score: 90, metric: '≤3.3 秒', detail: '顶级启动与极速，给内野防守极大压迫' },
        ],
      },
      stamina: {
        key: 'stamina',
        label: '体能',
        enLabel: 'STAMINA',
        testMethod: '标准平板支撑时长（兼顾比赛续航）',
        equipmentHint: '保持肩髋踝一线不塌腰，单次计时测试核心耐力',
        metricInput: {
          label: '平板支撑时长',
          unit: '秒',
          placeholder: '如 70',
          min: 10,
          max: 240,
          step: 5,
          anchors: [30, 45, 70, 95, 125],
        },
        levels: [
          { id: 'starter', label: '入门起步', score: 50, metric: '＜35 秒', detail: '连续训练 20 分钟后挥棒与投球容易变形' },
          { id: 'developing', label: '同龄基础', score: 62, metric: '35–55 秒', detail: '能完成 30 分钟训练，体能处于稳步积累期' },
          { id: 'standard', label: '同龄达标', score: 72, metric: '60–80 秒', detail: '核心稳固，可高质量完成 45 分钟训练或 4 局比赛' },
          { id: 'core', label: '队内主力', score: 82, metric: '85–110 秒', detail: '后半程体能优势明显，投打动作不易走样' },
          { id: 'elite', label: '同龄精英', score: 90, metric: '120 秒+', detail: '铁人级体能与专注力，双赛日依然保持高水准' },
        ],
      },
    },
  },
  U12: {
    group: 'U12',
    title: 'U12 少棒高阶标准（11–12岁）',
    ageRangeLabel: '11–12岁 · 46–50ft 投手丘 / 70ft 垒距',
    referenceNote: '参考 Little League Major / Pitch Hit & Run U12 基准，同龄达标基础分为 72。',
    benchmarkScore: AGE_BENCHMARK_SCORE,
    criteria: {
      contact: {
        key: 'contact',
        label: '打击',
        enLabel: 'CONTACT',
        testMethod: '14 米实战球速 10 球扎实击球数',
        equipmentHint: '常规 U12 投球速度下 10 球打实数（平飞/强劲穿越球）',
        metricInput: {
          label: '10球扎实击中',
          unit: '球',
          placeholder: '0–10',
          min: 0,
          max: 10,
          step: 1,
          anchors: [2, 3.5, 5.5, 7.5, 9],
        },
        levels: [
          { id: 'starter', label: '入门起步', score: 50, metric: '≤2 球', detail: '面对快速球较容易滞后，选球仍在磨合' },
          { id: 'developing', label: '同龄基础', score: 62, metric: '3–4 球', detail: '能跟上常规直球，遇到内外角变化较吃力' },
          { id: 'standard', label: '同龄达标', score: 72, metric: '5–6 球', detail: '击球节奏稳健，具备扎实的平飞击球率' },
          { id: 'core', label: '队内主力', score: 82, metric: '7–8 球', detail: '好球带判断清晰，能根据来球方向顺势推送' },
          { id: 'elite', label: '同龄精英', score: 90, metric: '9–10 球', detail: '强队核心打者水准，直球与变速球都能精准咬中' },
        ],
      },
      power: {
        key: 'power',
        label: '长打',
        enLabel: 'POWER',
        testMethod: '实打最远飞行距离（U12 墙距约 61 米）',
        equipmentHint: '标准 Little League 围墙 200ft（61 米），对比落点判断',
        metricInput: {
          label: '最远飞行距离',
          unit: '米',
          placeholder: '如 54',
          min: 15,
          max: 95,
          step: 1,
          anchors: [32, 42, 54, 62, 69],
        },
        levels: [
          { id: 'starter', label: '入门起步', score: 50, metric: '＜35 米', detail: '多为浅外野或内野安打（＜48 MPH）' },
          { id: 'developing', label: '同龄基础', score: 62, metric: '35–48 米', detail: '可打入外野中段（49–55 MPH）' },
          { id: 'standard', label: '同龄达标', score: 72, metric: '49–58 米', detail: '外野深远平飞与间隙二垒打能力（56–62 MPH）' },
          { id: 'core', label: '队内主力', score: 82, metric: '59–65 米', detail: '可直逼甚至越过 200ft 围墙（63–68 MPH）' },
          { id: 'elite', label: '同龄精英', score: 90, metric: '66 米+', detail: '同龄重炮，具备稳定过墙火力（69+ MPH）' },
        ],
      },
      control: {
        key: 'control',
        label: '控球',
        enLabel: 'CONTROL',
        testMethod: '14–15 米投手丘 10 球进好球带数',
        equipmentHint: '结合 U12 正式距离投 10 球，统计好球数及边角控制力',
        metricInput: {
          label: '10球进好球带',
          unit: '球',
          placeholder: '0–10',
          min: 0,
          max: 10,
          step: 1,
          anchors: [2.5, 4.5, 6, 7.5, 8.5],
        },
        levels: [
          { id: 'starter', label: '入门起步', score: 50, metric: '≤3 球', detail: '节奏与出手点波动大，容易出现保送危机' },
          { id: 'developing', label: '同龄基础', score: 62, metric: '4–5 球', detail: '能把球送进红中区域，但边角精度不足' },
          { id: 'standard', label: '同龄达标', score: 72, metric: '6 球', detail: '60% 稳定好球率，可独当一面吃下先发局数' },
          { id: 'core', label: '队内主力', score: 82, metric: '7–8 球', detail: '能压低球路控边角，配合变速球扰乱打者' },
          { id: 'elite', label: '同龄精英', score: 90, metric: '8–10 球', detail: '锦标赛王牌水准，两好球后精准诱导挥空' },
        ],
      },
      fielding: {
        key: 'fielding',
        label: '守备',
        enLabel: 'FIELDING',
        testMethod: '10 次实战强滚地/外野飞球零失误处理',
        equipmentHint: '实战击球节奏下统计稳定接球并准确传向目标垒的次数',
        metricInput: {
          label: '10球稳接准传',
          unit: '球',
          placeholder: '0–10',
          min: 0,
          max: 10,
          step: 1,
          anchors: [3.5, 5.5, 7.5, 8.5, 9.5],
        },
        levels: [
          { id: 'starter', label: '入门起步', score: 50, metric: '≤4 球', detail: '强袭球反应慢半拍，传球时机判断偏晚' },
          { id: 'developing', label: '同龄基础', score: 62, metric: '5–6 球', detail: '常规守备较稳，长距离传球力度仍在增长' },
          { id: 'standard', label: '同龄达标', score: 72, metric: '7–8 球', detail: '脚步积极、转传规范，懂得按出局数预判传球点' },
          { id: 'core', label: '队内主力', score: 82, metric: '8–9 球', detail: '移动接球干净利落，可配合完成双杀与截杀' },
          { id: 'elite', label: '同龄精英', score: 90, metric: '9–10 球', detail: '金手套级守备覆盖与强臂快出手' },
        ],
      },
      speed: {
        key: 'speed',
        label: '速度',
        enLabel: 'SPEED',
        testMethod: '21.3 米（70ft）本垒冲一垒秒表实测',
        equipmentHint: 'U12 中级垒距 21.3 米（若用 60ft 垒距请减 0.5 秒对照）',
        metricInput: {
          label: '跑一垒用时',
          unit: '秒',
          placeholder: '如 4.1',
          min: 3.0,
          max: 6.5,
          step: 0.1,
          lowerIsBetter: true,
          anchors: [5.1, 4.65, 4.15, 3.75, 3.45],
        },
        levels: [
          { id: 'starter', label: '入门起步', score: 50, metric: '＞4.9 秒', detail: '加速阶段较慢，需加强步频与爆发训练' },
          { id: 'developing', label: '同龄基础', score: 62, metric: '4.4–4.9 秒', detail: '常规跑垒水准，可稳妥执行战术推进' },
          { id: 'standard', label: '同龄达标', score: 72, metric: '4.0–4.3 秒', detail: '同龄中上游速度，具备良好盗垒起跑意识' },
          { id: 'core', label: '队内主力', score: 82, metric: '3.6–3.9 秒', detail: '跑垒极具破坏力，一垒安打常能顺势上二垒' },
          { id: 'elite', label: '同龄精英', score: 90, metric: '≤3.5 秒', detail: '开路先锋级别速度，大范围外野追球轻松覆盖' },
        ],
      },
      stamina: {
        key: 'stamina',
        label: '体能',
        enLabel: 'STAMINA',
        testMethod: '标准平板支撑时长（兼顾 6 局比赛续航）',
        equipmentHint: '单次规范平板支撑，衡量下肢与核心在多局比赛中的稳定度',
        metricInput: {
          label: '平板支撑时长',
          unit: '秒',
          placeholder: '如 90',
          min: 15,
          max: 300,
          step: 5,
          anchors: [45, 65, 92, 125, 155],
        },
        levels: [
          { id: 'starter', label: '入门起步', score: 50, metric: '＜50 秒', detail: '训练 30 分钟后体能下降较明显' },
          { id: 'developing', label: '同龄基础', score: 62, metric: '50–75 秒', detail: '可完整参与 45 分钟团队训练' },
          { id: 'standard', label: '同龄达标', score: 72, metric: '80–105 秒', detail: '体能扎实，可高专注完成 60 分钟训练与 6 局比赛' },
          { id: 'core', label: '队内主力', score: 82, metric: '110–140 秒', detail: '高强度后半段依旧保持球速与挥棒爆发' },
          { id: 'elite', label: '同龄精英', score: 90, metric: '150 秒+', detail: '核心与心肺极强，连战淘汰赛不掉状态' },
        ],
      },
    },
  },
  U14: {
    group: 'U14',
    title: 'U14 青少棒大场地标准（13–14岁）',
    ageRangeLabel: '13–14岁 · 54–60ft 投手丘 / 80–90ft 垒距',
    referenceNote: '参考青少棒大场地标准（60ft/90ft 过渡期），同龄达标基础分为 72。',
    benchmarkScore: AGE_BENCHMARK_SCORE,
    criteria: {
      contact: {
        key: 'contact',
        label: '打击',
        enLabel: 'CONTACT',
        testMethod: '16.5–18.4 米实战投球 10 球扎实击球数',
        equipmentHint: '青少棒实战球速与基础变化球下统计扎实击球数',
        metricInput: {
          label: '10球扎实击中',
          unit: '球',
          placeholder: '0–10',
          min: 0,
          max: 10,
          step: 1,
          anchors: [2, 3.5, 5.5, 7.5, 9],
        },
        levels: [
          { id: 'starter', label: '入门起步', score: 50, metric: '≤2 球', detail: '刚适应大场地与更快球速，挥棒路径易拉长' },
          { id: 'developing', label: '同龄基础', score: 62, metric: '3–4 球', detail: '能击中直球，面对变化球仍易重心前冲' },
          { id: 'standard', label: '同龄达标', score: 72, metric: '5–6 球', detail: '选球成熟，能将球稳定击向中左/中右方向' },
          { id: 'core', label: '队内主力', score: 82, metric: '7–8 球', detail: '全场击球分布均衡，两好球保护能力强' },
          { id: 'elite', label: '同龄精英', score: 90, metric: '9–10 球', detail: '具备市/省队主力打击手感与变化球识别力' },
        ],
      },
      power: {
        key: 'power',
        label: '长打',
        enLabel: 'POWER',
        testMethod: '实打最远飞行距离（或出棒初速参考）',
        equipmentHint: '大场地外野深远距离测试，参考球初速 67–73 MPH 为同龄达标',
        metricInput: {
          label: '最远飞行距离',
          unit: '米',
          placeholder: '如 68',
          min: 20,
          max: 120,
          step: 1,
          anchors: [44, 56, 68, 80, 90],
        },
        levels: [
          { id: 'starter', label: '入门起步', score: 50, metric: '＜48 米', detail: '力量处于发育早期（＜58 MPH）' },
          { id: 'developing', label: '同龄基础', score: 62, metric: '48–62 米', detail: '能打出外野平飞球（59–66 MPH）' },
          { id: 'standard', label: '同龄达标', score: 72, metric: '63–74 米', detail: '具备清脆的间隙二垒长打能力（67–73 MPH）' },
          { id: 'core', label: '队内主力', score: 82, metric: '75–85 米', detail: '球质沉重，能轰至警戒区（74–80 MPH）' },
          { id: 'elite', label: '同龄精英', score: 90, metric: '86 米+', detail: '青少棒中心炮手火力（81+ MPH）' },
        ],
      },
      control: {
        key: 'control',
        label: '控球',
        enLabel: 'CONTROL',
        testMethod: '16.5–18.4 米投手丘 10 球好球率与球种控制',
        equipmentHint: '大场地正式投手丘投 10 球，统计好球颗数与落点稳定度',
        metricInput: {
          label: '10球进好球带',
          unit: '球',
          placeholder: '0–10',
          min: 0,
          max: 10,
          step: 1,
          anchors: [2.5, 4.5, 6, 7.5, 8.5],
        },
        levels: [
          { id: 'starter', label: '入门起步', score: 50, metric: '≤3 球', detail: '初上大投手丘，放球节奏仍需建立' },
          { id: 'developing', label: '同龄基础', score: 62, metric: '4–5 球', detail: '直球大体进区，球路偏高容易挨打' },
          { id: 'standard', label: '同龄达标', score: 72, metric: '6 球', detail: '直球控球稳定，已开始搭配变速球' },
          { id: 'core', label: '队内主力', score: 82, metric: '7–8 球', detail: '双球种均能投进好球带，压低外角意识佳' },
          { id: 'elite', label: '同龄精英', score: 90, metric: '8–10 球', detail: '能按战术配球控四象限边角，临场心态沉稳' },
        ],
      },
      fielding: {
        key: 'fielding',
        label: '守备',
        enLabel: 'FIELDING',
        testMethod: '10 次大场地强袭球/长传零失误处理',
        equipmentHint: '大场地传球距离拉长，统计稳接 + 强臂直传到位次数',
        metricInput: {
          label: '10球稳接准传',
          unit: '球',
          placeholder: '0–10',
          min: 0,
          max: 10,
          step: 1,
          anchors: [4, 6, 7.5, 8.5, 9.5],
        },
        levels: [
          { id: 'starter', label: '入门起步', score: 50, metric: '≤5 球', detail: '长传跨距与快球反应仍在适应阶段' },
          { id: 'developing', label: '同龄基础', score: 62, metric: '6 球', detail: '基本功扎实，移动中快速出手有待提高' },
          { id: 'standard', label: '同龄达标', score: 72, metric: '7–8 球', detail: '站位预判准确，内野直传一垒稳定有力' },
          { id: 'core', label: '队内主力', score: 82, metric: '8–9 球', detail: '反手与行进间传球稳健，战术执行清晰' },
          { id: 'elite', label: '同龄精英', score: 90, metric: '9–10 球', detail: '覆盖面积大、臂力出色，可胜任中轴核心守位' },
        ],
      },
      speed: {
        key: 'speed',
        label: '速度',
        enLabel: 'SPEED',
        testMethod: '27.4 米（90ft）标准大场地跑一垒实测',
        equipmentHint: '标准大场地本垒至一垒 27.4 米，手机秒表测 2 次取最快',
        metricInput: {
          label: '跑一垒用时',
          unit: '秒',
          placeholder: '如 4.7',
          min: 3.6,
          max: 7.0,
          step: 0.1,
          lowerIsBetter: true,
          anchors: [5.7, 5.25, 4.75, 4.35, 4.05],
        },
        levels: [
          { id: 'starter', label: '入门起步', score: 50, metric: '＞5.5 秒', detail: '步幅与核心爆发仍在成长阶段' },
          { id: 'developing', label: '同龄基础', score: 62, metric: '5.0–5.5 秒', detail: '同龄常规跑垒节奏' },
          { id: 'standard', label: '同龄达标', score: 72, metric: '4.6–4.9 秒', detail: '大场地跑垒敏捷，绕垒线路合理' },
          { id: 'core', label: '队内主力', score: 82, metric: '4.2–4.5 秒', detail: '具备盗垒与内野安打速度威胁' },
          { id: 'elite', label: '同龄精英', score: 90, metric: '≤4.1 秒', detail: '青少棒顶尖快腿，攻守转换极快' },
        ],
      },
      stamina: {
        key: 'stamina',
        label: '体能',
        enLabel: 'STAMINA',
        testMethod: '标准平板支撑时长（兼顾 7 局大场地续航）',
        equipmentHint: '单次标准平板支撑秒数，评估力量与多局比赛恢复能力',
        metricInput: {
          label: '平板支撑时长',
          unit: '秒',
          placeholder: '如 110',
          min: 20,
          max: 360,
          step: 5,
          anchors: [55, 80, 110, 150, 185],
        },
        levels: [
          { id: 'starter', label: '入门起步', score: 50, metric: '＜60 秒', detail: '大场地跑动消耗大，后程易疲劳' },
          { id: 'developing', label: '同龄基础', score: 62, metric: '60–90 秒', detail: '能胜任 60 分钟系统训练' },
          { id: 'standard', label: '同龄达标', score: 72, metric: '95–125 秒', detail: '可稳定打满 75 分钟训练与 7 局比赛' },
          { id: 'core', label: '队内主力', score: 82, metric: '130–170 秒', detail: '力量耐力均衡，赛后恢复速度快' },
          { id: 'elite', label: '同龄精英', score: 90, metric: '180 秒+', detail: '高水准竞技体能，全程保持爆发力' },
        ],
      },
    },
  },
};

const SCORE_ANCHORS = [50, 62, 72, 82, 90] as const;

/**
 * Smoothly interpolates a concrete field/home measurement (e.g., 4.1s 60ft sprint or 7/10 hits)
 * into a calibrated 44–95 PES base stat score for the given age group.
 */
export function computeScoreFromMeasurement(
  value: number,
  config: AbilityMetricInputConfig,
): number {
  if (!Number.isFinite(value)) return AGE_BENCHMARK_SCORE;
  const anchors = config.anchors;

  if (config.lowerIsBetter) {
    // anchors are descending (slower -> faster)
    if (value >= anchors[0]) {
      const extra = (value - anchors[0]) / Math.max(0.2, anchors[0] - anchors[1]);
      return Math.max(44, Math.min(50, Math.round(50 - extra * 6)));
    }
    if (value <= anchors[4]) {
      const extra = (anchors[4] - value) / Math.max(0.2, anchors[3] - anchors[4]);
      return Math.max(90, Math.min(95, Math.round(90 + extra * 5)));
    }
    for (let i = 0; i < 4; i++) {
      if (value <= anchors[i] && value >= anchors[i + 1]) {
        const span = anchors[i] - anchors[i + 1];
        const t = span > 0 ? (anchors[i] - value) / span : 0;
        return Math.round(
          SCORE_ANCHORS[i] + t * (SCORE_ANCHORS[i + 1] - SCORE_ANCHORS[i]),
        );
      }
    }
    return AGE_BENCHMARK_SCORE;
  }

  // Higher is better: anchors are ascending
  if (value <= anchors[0]) {
    const extra = (anchors[0] - value) / Math.max(1, anchors[1] - anchors[0]);
    return Math.max(44, Math.min(50, Math.round(50 - extra * 6)));
  }
  if (value >= anchors[4]) {
    const extra = (value - anchors[4]) / Math.max(1, anchors[4] - anchors[3]);
    return Math.max(90, Math.min(95, Math.round(90 + extra * 5)));
  }
  for (let i = 0; i < 4; i++) {
    if (value >= anchors[i] && value <= anchors[i + 1]) {
      const span = anchors[i + 1] - anchors[i];
      const t = span > 0 ? (value - anchors[i]) / span : 0;
      return Math.round(
        SCORE_ANCHORS[i] + t * (SCORE_ANCHORS[i + 1] - SCORE_ANCHORS[i]),
      );
    }
  }
  return AGE_BENCHMARK_SCORE;
}

export function getAbilityTierLabel(score: number): {
  label: string;
  toneClass: string;
  nearestLevelId: AbilityLevelOption['id'];
} {
  if (score >= 86) {
    return {
      label: '同龄精英',
      toneClass: 'text-[#12803E]',
      nearestLevelId: 'elite',
    };
  }
  if (score >= 77) {
    return {
      label: '队内主力',
      toneClass: 'text-[#B45309]',
      nearestLevelId: 'core',
    };
  }
  if (score >= 67) {
    return {
      label: '同龄达标',
      toneClass: 'text-[#1C2D4A]',
      nearestLevelId: 'standard',
    };
  }
  if (score >= 56) {
    return {
      label: '同龄基础',
      toneClass: 'text-[#475569]',
      nearestLevelId: 'developing',
    };
  }
  return {
    label: '入门起步',
    toneClass: 'text-[#64748B]',
    nearestLevelId: 'starter',
  };
}

export function estimateQuickOvrFromBaseStats(
  baseStats: PlayerBaseStats,
): number {
  const avg =
    (baseStats.contact +
      baseStats.power +
      baseStats.control +
      baseStats.fielding +
      baseStats.speed +
      baseStats.stamina) /
    6;
  return Math.max(40, Math.min(99, Math.round(avg)));
}
