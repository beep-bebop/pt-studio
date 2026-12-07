/**
 * 步骤编译器与动态时长计算器
 * 将物理治疗动作参数编译为精确的时间轴步骤数组，便于断点恢复与总时长估算。
 */
export function parsePyramid(str) {
  const arr = String(str || '6-4-2')
    .split(/[-,，\s]+/)
    .map((n) => parseInt(n, 10))
    .filter((n) => !Number.isNaN(n) && n > 0);
  return arr.length ? arr : [6, 4, 2];
}

export function buildExerciseSteps(ex) {
  const steps = [];
  const p = ex.params;

  // 起始准备 5 秒
  const firstSideLabel = ex.sideLabels?.[0] || '左侧';
  const hasSides = ex.type.includes('bilateral') || ex.type === 'tempo_asymmetric';
  steps.push({
    phase: 'prep',
    label: hasSides ? `准备体位 · ${firstSideLabel}` : '准备体位',
    sub: '调整好呼吸与中立位，即将开始',
    duration: 5,
    side: hasSides ? 'left' : null,
    sideLabel: hasSides ? firstSideLabel : null,
    setInfo: '准备阶段',
    repInfo: ex.name,
    sound: 'relax',
    voice: hasSides ? `准备开始，${ex.name}，先做${firstSideLabel}` : `准备开始，${ex.name}`,
    isBreath: false,
  });

  if (ex.type === 'breath') {
    for (let s = 1; s <= p.sets; s++) {
      for (let r = 1; r <= p.reps; r++) {
        steps.push({
          phase: 'inhale',
          label: '鼻吸气 · 送向右侧后背',
          sub: '轻柔扩张侧肋，尾骨平贴',
          duration: p.inhaleSec,
          side: null,
          setInfo: `第 ${s} / ${p.sets} 组`,
          repInfo: `第 ${r} / ${p.reps} 次呼吸`,
          sound: 'inhale',
          voice: r === 1 ? '鼻吸气' : '',
          isBreath: true,
        });
        steps.push({
          phase: 'exhale',
          label: '轻缓呼气 · 沉平下肋骨',
          sub: '勿用力卷腹死夹，柔和放松',
          duration: p.exhaleSec,
          side: null,
          setInfo: `第 ${s} / ${p.sets} 组`,
          repInfo: `第 ${r} / ${p.reps} 次呼吸`,
          sound: 'exhale',
          voice: r === 1 ? '轻缓呼气' : '',
          isBreath: true,
        });
      }
      if (s < p.sets) {
        steps.push({
          phase: 'rest',
          label: '组间休息',
          sub: '自然呼吸，感受神经张力下降',
          duration: p.restSec,
          side: null,
          setInfo: `已完成第 ${s} / ${p.sets} 组`,
          repInfo: '准备下一组',
          sound: 'rest',
          voice: '组间休息',
          isBreath: false,
        });
      }
    }
  } else if (ex.type === 'pyramid') {
    const pyr = parsePyramid(p.pyramid);
    pyr.forEach((repsInSet, sIdx) => {
      for (let r = 1; r <= repsInSet; r++) {
        steps.push({
          phase: 'hold',
          label: '静态保持 · 核心中轴稳定',
          sub: '保持腰椎中立，均匀浅呼吸',
          duration: p.holdSec,
          side: null,
          setInfo: `金字塔 第 ${sIdx + 1}/${pyr.length} 组 (${repsInSet}次)`,
          repInfo: `第 ${r} / ${repsInSet} 次`,
          sound: 'hold',
          voice: r === 1 ? `第${sIdx + 1}组开始，保持${p.holdSec}秒` : '保持',
          isBreath: false,
        });
        if (r < repsInSet) {
          steps.push({
            phase: 'rep_relax',
            label: '次间放松回气',
            sub: '短暂彻底卸载张力',
            duration: p.repRelaxSec,
            side: null,
            setInfo: `金字塔 第 ${sIdx + 1}/${pyr.length} 组 (${repsInSet}次)`,
            repInfo: `准备第 ${r + 1} 次`,
            sound: 'relax',
            voice: '放松',
            isBreath: false,
          });
        }
      }
      if (sIdx < pyr.length - 1) {
        steps.push({
          phase: 'rest',
          label: '组间彻底放松回气',
          sub: '完全放松核心，平稳呼吸',
          duration: p.restSec,
          side: null,
          setInfo: `已完成 ${repsInSet} 次组`,
          repInfo: `下一组：${pyr[sIdx + 1]} 次`,
          sound: 'rest',
          voice: '组间休息，彻底放松回气',
          isBreath: false,
        });
      }
    });
  } else if (ex.type === 'pyramid_bilateral') {
    const pyr = parsePyramid(p.pyramid);
    const [leftLabel, rightLabel] = ex.sideLabels || ['左侧', '右侧'];

    if (ex.sideOrder === 'sequential') {
      // 先完整做完一侧（如左腿屈膝 6-4-2），再做另一侧（右腿屈膝 6-4-2）
      [
        { side: 'left', sideText: leftLabel },
        { side: 'right', sideText: rightLabel },
      ].forEach(({ side, sideText }, sideIdx) => {
        if (sideIdx === 1) {
          steps.push({
            phase: 'switch_side',
            label: `换侧休息 · 准备${sideText}`,
            sub: `${leftLabel} ${p.pyramid} 已完成，彻底放松并切换为${sideText}`,
            duration: p.restSec,
            side: 'right',
            sideLabel: rightLabel,
            setInfo: `切换至${sideText}`,
            repInfo: `即将开始 ${p.pyramid}`,
            sound: 'switch',
            voice: `${leftLabel}已完成，休息并换${sideText}`,
            isBreath: false,
          });
        }
        pyr.forEach((repsInSet, sIdx) => {
          for (let r = 1; r <= repsInSet; r++) {
            steps.push({
              phase: 'hold',
              label: `${sideText}保持 · 核心中轴稳定`,
              sub: '保持腰椎中立，均匀浅呼吸',
              duration: p.holdSec,
              side,
              sideLabel: sideText,
              setInfo: `${sideText} · 第 ${sIdx + 1}/${pyr.length} 组 (${repsInSet}次)`,
              repInfo: `第 ${r} / ${repsInSet} 次`,
              sound: 'hold',
              voice: r === 1 ? `${sideText}第${sIdx + 1}组开始，保持${p.holdSec}秒` : '保持',
              isBreath: false,
            });
            if (r < repsInSet) {
              steps.push({
                phase: 'rep_relax',
                label: '次间放松回气',
                sub: '短暂彻底卸载张力',
                duration: p.repRelaxSec,
                side,
                sideLabel: sideText,
                setInfo: `${sideText} · 第 ${sIdx + 1}/${pyr.length} 组 (${repsInSet}次)`,
                repInfo: `准备第 ${r + 1} 次`,
                sound: 'relax',
                voice: '放松',
                isBreath: false,
              });
            }
          }
          if (sIdx < pyr.length - 1) {
            steps.push({
              phase: 'rest',
              label: '组间彻底放松回气',
              sub: '完全放松核心，平稳呼吸',
              duration: p.restSec,
              side,
              sideLabel: sideText,
              setInfo: `${sideText} 已完成 ${repsInSet} 次组`,
              repInfo: `下一组：${sideText} ${pyr[sIdx + 1]} 次`,
              sound: 'rest',
              voice: '组间休息，彻底放松回气',
              isBreath: false,
            });
          }
        });
      });
    } else {
      // 交替双侧金字塔（如屈膝侧桥、鸟狗式：左6右6 休30s -> 左4右4 休30s -> 左2右2）
      pyr.forEach((repsInSet, sIdx) => {
        ['left', 'right'].forEach((side, sideIdx) => {
          const sideText = side === 'left' ? leftLabel : rightLabel;
          if (sideIdx === 1) {
            steps.push({
              phase: 'switch_side',
              label: `换边 · 准备${rightLabel}`,
              sub: '平稳切换体位，保持躯干平直',
              duration: 5,
              side: 'right',
              sideLabel: rightLabel,
              setInfo: `金字塔 第 ${sIdx + 1}/${pyr.length} 组 (${repsInSet}次)`,
              repInfo: `切换至${rightLabel}`,
              sound: 'switch',
              voice: `换${rightLabel}准备`,
              isBreath: false,
            });
          }
          for (let r = 1; r <= repsInSet; r++) {
            steps.push({
              phase: 'hold',
              label: `${sideText}保持 · 中轴稳定`,
              sub: ex.id === 'ex_birddog' ? '后伸腿绝不超过臀线' : '保持躯干平直不塌陷',
              duration: p.holdSec,
              side,
              sideLabel: sideText,
              setInfo: `金字塔 第 ${sIdx + 1}/${pyr.length} 组 (${repsInSet}次)`,
              repInfo: `${sideText} · 第 ${r} / ${repsInSet} 次`,
              sound: 'hold',
              voice: r === 1 ? `${sideText}开始，保持${p.holdSec}秒` : '保持',
              isBreath: false,
            });
            if (r < repsInSet) {
              steps.push({
                phase: 'rep_relax',
                label: '次间放松回气',
                sub: '短暂放松，准备下一次',
                duration: p.repRelaxSec,
                side,
                sideLabel: sideText,
                setInfo: `金字塔 第 ${sIdx + 1}/${pyr.length} 组 (${repsInSet}次)`,
                repInfo: `${sideText} · 准备第 ${r + 1} 次`,
                sound: 'relax',
                voice: '放松',
                isBreath: false,
              });
            }
          }
        });
        if (sIdx < pyr.length - 1) {
          steps.push({
            phase: 'rest',
            label: '组间彻底放松回气',
            sub: '双侧均已完成，彻底放松',
            duration: p.restSec,
            side: null,
            setInfo: `已完成 ${repsInSet} 次双侧组`,
            repInfo: `下一组：每侧 ${pyr[sIdx + 1]} 次`,
            sound: 'rest',
            voice: '组间休息，彻底放松',
            isBreath: false,
          });
        }
      });
    }
  } else if (ex.type === 'tempo_bilateral') {
    const labels = ex.tempoLabels || ['动作去程', '终点停顿', '缓慢回位'];
    for (let s = 1; s <= p.sets; s++) {
      ['left', 'right'].forEach((side, sideIdx) => {
        const sideText = side === 'left' ? '左侧' : '右侧';
        const outDuration = side === 'left' && p.leftOutSec ? p.leftOutSec : p.outSec;
        if (sideIdx === 1) {
          steps.push({
            phase: 'switch_side',
            label: '换边 · 准备右侧',
            sub: '平稳切换至右侧体位',
            duration: 5,
            side: 'right',
            setInfo: `第 ${s} / ${p.sets} 组`,
            repInfo: '切换至右侧',
            sound: 'switch',
            voice: '换右侧准备',
            isBreath: false,
          });
        }
        for (let r = 1; r <= p.reps; r++) {
          steps.push({
            phase: 'move_in',
            label: `${sideText} · ${labels[0]}`,
            sub: side === 'left' && ex.leftNote ? ex.leftNote : '控制节奏，勿借力代偿',
            duration: p.inSec,
            side,
            setInfo: `第 ${s} / ${p.sets} 组`,
            repInfo: `${sideText} · 第 ${r} / ${p.reps} 次`,
            sound: 'inhale',
            voice: r === 1 ? `${sideText}第${s}组开始` : '',
            isBreath: false,
          });
          steps.push({
            phase: 'move_hold',
            label: `${sideText} · ${labels[1]}`,
            sub: '保持稳定，感受目标肌群发力',
            duration: p.holdSec,
            side,
            setInfo: `第 ${s} / ${p.sets} 组`,
            repInfo: `${sideText} · 第 ${r} / ${p.reps} 次`,
            sound: 'hold',
            voice: '',
            isBreath: false,
          });
          steps.push({
            phase: 'move_out',
            label: `${sideText} · ${labels[2]}`,
            sub: side === 'left' && p.leftOutSec ? `左侧放更慢（${outDuration}秒），离心控制` : '平稳回归起始位',
            duration: outDuration,
            side,
            setInfo: `第 ${s} / ${p.sets} 组`,
            repInfo: `${sideText} · 第 ${r} / ${p.reps} 次`,
            sound: 'relax',
            voice: '',
            isBreath: false,
          });
        }
      });
      if (s < p.sets) {
        steps.push({
          phase: 'rest',
          label: '组间休息',
          sub: '放松下肢与髋部，调整呼吸',
          duration: p.restSec,
          side: null,
          setInfo: `已完成第 ${s} / ${p.sets} 组`,
          repInfo: '准备下一组',
          sound: 'rest',
          voice: '组间休息',
          isBreath: false,
        });
      }
    }
  } else if (ex.type === 'tempo_asymmetric') {
    const labels = ex.tempoLabels || ['前推', '停顿', '回位'];
    const plan = [
      { side: 'left', sideText: '左侧', sets: p.leftSets, reps: p.leftReps },
      { side: 'right', sideText: '右侧', sets: p.rightSets, reps: p.rightReps },
    ];
    plan.forEach((sidePlan, pIdx) => {
      if (pIdx === 1 && sidePlan.sets > 0) {
        steps.push({
          phase: 'switch_side',
          label: '换边 · 准备右侧',
          sub: `右侧将进行 ${sidePlan.sets} 组 × ${sidePlan.reps} 次`,
          duration: 5,
          side: 'right',
          setInfo: '切换至右侧',
          repInfo: '前脚跟压死地面',
          sound: 'switch',
          voice: '换右侧准备',
          isBreath: false,
        });
      }
      for (let s = 1; s <= sidePlan.sets; s++) {
        for (let r = 1; r <= sidePlan.reps; r++) {
          steps.push({
            phase: 'move_in',
            label: `${sidePlan.sideText} · ${labels[0]}`,
            sub: '膝盖对准第 2、3 脚趾方向',
            duration: p.inSec,
            side: sidePlan.side,
            setInfo: `${sidePlan.sideText} 第 ${s} / ${sidePlan.sets} 组`,
            repInfo: `第 ${r} / ${sidePlan.reps} 次`,
            sound: 'inhale',
            voice: r === 1 ? `${sidePlan.sideText}第${s}组开始` : '',
            isBreath: false,
          });
          steps.push({
            phase: 'move_hold',
            label: `${sidePlan.sideText} · ${labels[1]}`,
            sub: '脚跟绝不离地',
            duration: p.holdSec,
            side: sidePlan.side,
            setInfo: `${sidePlan.sideText} 第 ${s} / ${sidePlan.sets} 组`,
            repInfo: `第 ${r} / ${sidePlan.reps} 次`,
            sound: 'hold',
            voice: '',
            isBreath: false,
          });
          steps.push({
            phase: 'move_out',
            label: `${sidePlan.sideText} · ${labels[2]}`,
            sub: '平稳回到起始位',
            duration: p.outSec,
            side: sidePlan.side,
            setInfo: `${sidePlan.sideText} 第 ${s} / ${sidePlan.sets} 组`,
            repInfo: `第 ${r} / ${sidePlan.reps} 次`,
            sound: 'relax',
            voice: '',
            isBreath: false,
          });
        }
        if (s < sidePlan.sets) {
          steps.push({
            phase: 'rest',
            label: '组间休息',
            sub: '放松脚踝与小腿',
            duration: p.restSec,
            side: sidePlan.side,
            setInfo: `${sidePlan.sideText} 已完成第 ${s} 组`,
            repInfo: '准备下一组',
            sound: 'rest',
            voice: '组间休息',
            isBreath: false,
          });
        }
      }
    });
  } else if (ex.type === 'hold') {
    for (let s = 1; s <= p.sets; s++) {
      steps.push({
        phase: 'hold',
        label: '静态保持 · 45° 浅蹲夹枕',
        sub: '左脚回正，轻夹软球，均匀呼吸',
        duration: p.holdSec,
        side: null,
        setInfo: `第 ${s} / ${p.sets} 组`,
        repInfo: `维持 ${p.holdSec} 秒`,
        sound: 'hold',
        voice: `第${s}组开始，保持${p.holdSec}秒`,
        isBreath: false,
      });
      if (s < p.sets) {
        steps.push({
          phase: 'rest',
          label: '组间休息',
          sub: '起身轻晃双腿，放松股四头肌',
          duration: p.restSec,
          side: null,
          setInfo: `已完成第 ${s} / ${p.sets} 组`,
          repInfo: '准备下一组',
          sound: 'rest',
          voice: '组间休息',
          isBreath: false,
        });
      }
    }
  } else if (ex.type === 'tempo') {
    const labels = ex.tempoLabels || ['上滑', '停顿', '回落'];
    for (let s = 1; s <= p.sets; s++) {
      for (let r = 1; r <= p.reps; r++) {
        steps.push({
          phase: 'move_in',
          label: labels[0],
          sub: '沉肋锁腰，呼气轻推墙',
          duration: p.inSec,
          side: null,
          setInfo: `第 ${s} / ${p.sets} 组`,
          repInfo: `第 ${r} / ${p.reps} 次`,
          sound: 'inhale',
          voice: r === 1 ? `第${s}组开始` : '',
          isBreath: false,
        });
        steps.push({
          phase: 'move_hold',
          label: labels[1],
          sub: '右肩不耸、下腰不反弓',
          duration: p.holdSec,
          side: null,
          setInfo: `第 ${s} / ${p.sets} 组`,
          repInfo: `第 ${r} / ${p.reps} 次`,
          sound: 'hold',
          voice: '',
          isBreath: false,
        });
        steps.push({
          phase: 'move_out',
          label: labels[2],
          sub: '控制回到胸口高度',
          duration: p.outSec,
          side: null,
          setInfo: `第 ${s} / ${p.sets} 组`,
          repInfo: `第 ${r} / ${p.reps} 次`,
          sound: 'relax',
          voice: '',
          isBreath: false,
        });
      }
      if (s < p.sets) {
        steps.push({
          phase: 'rest',
          label: '组间休息',
          sub: '双肩自然垂落放松',
          duration: p.restSec,
          side: null,
          setInfo: `已完成第 ${s} / ${p.sets} 组`,
          repInfo: '准备下一组',
          sound: 'rest',
          voice: '组间休息',
          isBreath: false,
        });
      }
    }
  } else if (ex.type === 'cooldown_dual') {
    for (let r = 1; r <= p.chinReps; r++) {
      steps.push({
        phase: 'hold',
        label: '轻柔水平收下巴',
        sub: '头枕部轻靠墙，切勿仰头或耸肩',
        duration: p.chinHoldSec,
        side: null,
        setInfo: '阶段 1 · 颈肩归位',
        repInfo: `第 ${r} / ${p.chinReps} 次`,
        sound: 'hold',
        voice: r === 1 ? '阶段一，水平收下巴' : '收下巴',
        isBreath: false,
      });
      steps.push({
        phase: 'rep_relax',
        label: '轻柔放松',
        sub: '双肩下沉，感受左肩胛骨缝松开',
        duration: p.chinRelaxSec,
        side: null,
        setInfo: '阶段 1 · 颈肩归位',
        repInfo: '放松回气',
        sound: 'relax',
        voice: '放松',
        isBreath: false,
      });
    }
    for (let r = 1; r <= p.breathReps; r++) {
      steps.push({
        phase: 'inhale',
        label: '温和鼻吸气',
        sub: '双肩沉静，自然吸气',
        duration: p.inhaleSec,
        side: null,
        setInfo: '阶段 2 · 温和呼吸收操',
        repInfo: `第 ${r} / ${p.breathReps} 次呼吸`,
        sound: 'inhale',
        voice: r === 1 ? '阶段二，温和呼吸收操，吸气' : '',
        isBreath: true,
      });
      steps.push({
        phase: 'exhale',
        label: '缓慢长呼气',
        sub: '双肩随呼气自然下沉放松',
        duration: p.exhaleSec,
        side: null,
        setInfo: '阶段 2 · 温和呼吸收操',
        repInfo: `第 ${r} / ${p.breathReps} 次呼吸`,
        sound: 'exhale',
        voice: r === 1 ? '慢呼气' : '',
        isBreath: true,
      });
    }
  }

  return steps;
}

export function estimateExerciseSec(ex) {
  return buildExerciseSteps(ex).reduce((sum, s) => sum + s.duration, 0);
}

export function formatMinutesLabel(totalSec) {
  const mins = Math.max(1, Math.round(totalSec / 60));
  return `约 ${mins} 分钟`;
}

export function getExerciseSummaryText(ex) {
  const p = ex.params;
  if (ex.type === 'breath') return `${p.sets}组 × ${p.reps}次 · 吸${p.inhaleSec}s/呼${p.exhaleSec}s`;
  if (ex.type === 'pyramid') return `金字塔 ${p.pyramid} · 保持${p.holdSec}s · 休${p.restSec}s`;
  if (ex.type === 'pyramid_bilateral') {
    if (ex.sideOrder === 'sequential' && ex.sideLabels) {
      return `${ex.sideLabels[0]} ${p.pyramid} + ${ex.sideLabels[1]} ${p.pyramid} · 保持${p.holdSec}s · 休${p.restSec}s`;
    }
    return `每侧 ${p.pyramid} · 保持${p.holdSec}s · 休${p.restSec}s`;
  }
  if (ex.type === 'tempo_bilateral') {
    const leftNote = p.leftOutSec && p.leftOutSec !== p.outSec ? ` · 左慢放${p.leftOutSec}s` : '';
    return `左右各${p.sets}组 × ${p.reps}次 · 停${p.holdSec}s${leftNote}`;
  }
  if (ex.type === 'tempo_asymmetric') return `左${p.leftSets}×${p.leftReps} · 右${p.rightSets}×${p.rightReps} · 停${p.holdSec}s`;
  if (ex.type === 'hold') return `${p.sets}组 × ${p.holdSec}秒 · 休${p.restSec}s`;
  if (ex.type === 'tempo') return `${p.sets}组 × ${p.reps}次 · 停${p.holdSec}s`;
  if (ex.type === 'cooldown_dual') return `收下巴${p.chinReps}次(${p.chinHoldSec}s) + 呼吸${p.breathReps}次`;
  return '';
}
