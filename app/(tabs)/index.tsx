import React, { useState, useEffect, useRef } from 'react';
import { StyleSheet, Text, View, TouchableOpacity, ScrollView, SafeAreaView, Alert } from 'react-native';
import * as Location from 'expo-location';
import * as Speech from 'expo-speech';
import { Audio } from 'expo-av';

export default function App() {
  // 状态管理
  const [seconds, setSeconds] = useState(720); // 12分钟倒计时
  const [isActive, setIsActive] = useState(false);
  const [distance, setDistance] = useState(0); // 单位：米
  const [locationSubscription, setLocationSubscription] = useState(null);
  
  // 自定义播报点（剩余秒数：文字内容）
  const [reminders, setReminders] = useState([
    { time: 660, text: "已跑1分钟，保持呼吸节奏" },
    { time: 600, text: "已跑2分钟，继续坚持" },
    { time: 540, text: "已跑3分钟，加油" },
    { time: 480, text: "已跑4分钟，一半路程快到了" },
    { time: 420, text: "已跑5分钟，保持节奏" },
    { time: 360, text: "半程已过，加油！" },
    { time: 300, text: "还剩5分钟" },
    { time: 240, text: "还剩4分钟" },
    { time: 180, text: "还剩3分钟" },
    { time: 120, text: "还剩2分钟" },
    { time: 60, text: "最后一分钟，全力冲刺！" },
    { time: 30, text: "最后30秒，冲刺！" },
    { time: 10, text: "最后10秒！" },
  ]);

  const lastLocation = useRef(null);
  const lastMinuteReport = useRef(null); // 记录上次整分钟播报的时间
  const lastTenSecondsInterval = useRef(null); // 最后10秒的定时器
  const isLastTenSecondsActive = useRef(false); // 标记是否正在最后10秒播报

  // 初始化音频模式 (核心：压低其他APP音量)
  useEffect(() => {
    const setupAudio = async () => {
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        staysActiveInBackground: true,
        interruptionModeIOS: 2, // DuckOthers
        playsInSilentModeIOS: true,
        shouldDuckAndroid: true,
        interruptionModeAndroid: 2, // DuckOthers
      });
    };
    setupAudio();
  }, []);

  // 计时器逻辑
  useEffect(() => {
    let interval = null;
    if (isActive && seconds > 0) {
      interval = setInterval(() => {
        setSeconds((prev) => {
          const nextSec = prev - 1;
          checkAndSpeak(nextSec);
          return nextSec;
        });
      }, 1000);
    } else if (seconds === 0) {
      stopTest();
    }
    return () => clearInterval(interval);
  }, [isActive, seconds]);

  // 检查并播报
  const checkAndSpeak = (currentSec) => {
    // 计算已跑时间（12分钟 - 剩余时间）
    const elapsedMinutes = Math.floor((720 - currentSec) / 60);
    const elapsedSeconds = 720 - currentSec;
    
    // 计算配速（分钟/公里）
    let pace = 0;
    if (distance > 0) {
      pace = (elapsedSeconds / 60) / (distance / 1000); // 分钟/公里
    }

    // 1. 每分钟播报一次完整报告
    if (elapsedSeconds > 0 && elapsedSeconds % 60 === 0 && elapsedSeconds !== lastMinuteReport.current) {
      lastMinuteReport.current = elapsedSeconds;
      const reportText = generateMinuteReport(elapsedMinutes, distance, pace);
      Speech.speak(reportText, { language: 'zh-CN' });
    }

    // 2. 检查预设的播报点
    const reminder = reminders.find(r => r.time === currentSec);
    if (reminder) {
      // 对于最后10秒的特殊处理
      if (reminder.time === 10) {
        startLastTenSecondsCountdown();
      } else {
        Speech.speak(reminder.text, { language: 'zh-CN' });
      }
    }

    // 3. 最后30秒播报
    if (currentSec === 30) {
      Speech.speak("最后30秒，冲刺！", { language: 'zh-CN' });
    }
  };

  // 生成每分钟的报告
  const generateMinuteReport = (minutes, currentDistance, pace) => {
    let report = `已跑${minutes}分钟，`;
    report += `距离${Math.round(currentDistance)}米，`;
    
    if (pace && isFinite(pace)) {
      const paceMin = Math.floor(pace);
      const paceSec = Math.floor((pace - paceMin) * 60);
      report += `配速${paceMin}分${paceSec}秒每公里。`;
    } else {
      report += `继续加油！`;
    }
    
    return report;
  };

  // 开始最后10秒倒计时
  const startLastTenSecondsCountdown = () => {
    // 如果已经在最后10秒播报中，不要重复启动
    if (isLastTenSecondsActive.current) return;
    
    isLastTenSecondsActive.current = true;
    
    // 清除之前的定时器
    if (lastTenSecondsInterval.current) {
      clearInterval(lastTenSecondsInterval.current);
    }

    // 开始每秒播报
    let count = 10;
    const speakCountdown = () => {
      if (count > 0) {
        Speech.speak(count.toString(), { language: 'zh-CN' });
        count--;
      } else {
        // 播报结束
        Speech.speak("结束！", { language: 'zh-CN' });
        clearInterval(lastTenSecondsInterval.current);
        isLastTenSecondsActive.current = false;
      }
    };

    // 立即播报10，然后每秒播报
    speakCountdown();
    lastTenSecondsInterval.current = setInterval(speakCountdown, 1000);
  };

  // 开始测试
  const startTest = async () => {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert("权限错误", "需要GPS权限来计算跑步距离");
      return;
    }

    setIsActive(true);
    setDistance(0);
    setSeconds(720);
    lastMinuteReport.current = null;
    isLastTenSecondsActive.current = false;
    
    // 清除可能遗留的最后10秒定时器
    if (lastTenSecondsInterval.current) {
      clearInterval(lastTenSecondsInterval.current);
    }

    // 开启实时位置追踪
    const sub = await Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.BestForNavigation,
        distanceInterval: 5, // 每移动5米更新一次
      },
      (location) => {
        if (lastLocation.current) {
          const dist = calculateDistance(
            lastLocation.current.coords.latitude,
            lastLocation.current.coords.longitude,
            location.coords.latitude,
            location.coords.longitude
          );
          setDistance(prev => prev + dist);
        }
        lastLocation.current = location;
      }
    );
    setLocationSubscription(sub);
    Speech.speak("12分钟跑测试开始，祝你好运！", { language: 'zh-CN' });
  };

  // 停止测试
  const stopTest = () => {
    setIsActive(false);
    locationSubscription?.remove();
    
    // 清除最后10秒的定时器
    if (lastTenSecondsInterval.current) {
      clearInterval(lastTenSecondsInterval.current);
      isLastTenSecondsActive.current = false;
    }
    
    const vo2Max = ((distance - 504.9) / 44.73).toFixed(2);
    Alert.alert("测试结束", `总距离：${Math.round(distance)}米\n估算最大摄氧量：${vo2Max}`);
  };

  // 经纬度算距离 (Haversine公式)
  const calculateDistance = (lat1, lon1, lat2, lon2) => {
    const R = 6371e3; // 地球半径(米)
    const φ1 = lat1 * Math.PI/180;
    const φ2 = lat2 * Math.PI/180;
    const Δφ = (lat2-lat1) * Math.PI/180;
    const Δλ = (lon2-lon1) * Math.PI/180;
    const a = Math.sin(Δφ/2) * Math.sin(Δφ/2) +
              Math.cos(φ1) * Math.cos(φ2) *
              Math.sin(Δλ/2) * Math.sin(Δλ/2);
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  };

  // 格式化时间
  const formatTime = (s) => {
    const mins = Math.floor(s / 60);
    const secs = s % 60;
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>12 MIN RUN</Text>
      </View>

      <View style={styles.statsContainer}>
        <Text style={styles.timerLabel}>剩余时间</Text>
        <Text style={styles.timer}>{formatTime(seconds)}</Text>
        
        <View style={styles.divider} />
        
        <Text style={styles.distanceLabel}>当前距离 (米)</Text>
        <Text style={styles.distance}>{Math.round(distance)}</Text>
        
        {/* 实时配速显示 */}
        {distance > 0 && seconds < 720 && (
          <View style={styles.paceContainer}>
            <Text style={styles.paceLabel}>当前配速</Text>
            <Text style={styles.paceValue}>
              {(() => {
                const elapsedSeconds = 720 - seconds;
                const pace = (elapsedSeconds / 60) / (distance / 1000);
                if (pace && isFinite(pace)) {
                  const paceMin = Math.floor(pace);
                  const paceSec = Math.floor((pace - paceMin) * 60);
                  return `${paceMin}'${paceSec}" /km`;
                }
                return "--'--\" /km";
              })()}
            </Text>
          </View>
        )}
      </View>

      <View style={styles.reminderList}>
        <Text style={styles.listTitle}>播报计划：</Text>
        <ScrollView>
          <Text style={styles.reminderItem}>⏱️ 每分钟：剩余时间/距离/配速</Text>
          <Text style={styles.reminderItem}>🔊 最后30秒：语音提醒</Text>
          <Text style={styles.reminderItem}>🔟 最后10秒：每秒倒计时</Text>
          <Text style={styles.listSubTitle}>预设播报点：</Text>
          {reminders.map((r, i) => (
            <Text key={i} style={styles.reminderItem}>
              🕒 剩 {Math.floor(r.time/60)}:{r.time%60<10?'0':''}{r.time%60}: "{r.text}"
            </Text>
          ))}
        </ScrollView>
      </View>

      <TouchableOpacity 
        style={[styles.button, isActive ? styles.buttonStop : styles.buttonStart]} 
        onPress={isActive ? stopTest : startTest}
      >
        <Text style={styles.buttonText}>{isActive ? "结束测试" : "开始跑步"}</Text>
      </TouchableOpacity>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  header: { marginTop: 40, alignItems: 'center' },
  title: { color: '#00FF9D', fontSize: 24, fontWeight: '900', letterSpacing: 4 },
  statsContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  timerLabel: { color: '#888', fontSize: 16, textTransform: 'uppercase' },
  timer: { color: '#fff', fontSize: 100, fontWeight: '200', fontFamily: 'System' },
  distanceLabel: { color: '#888', fontSize: 16, marginTop: 20 },
  distance: { color: '#00FF9D', fontSize: 60, fontWeight: 'bold' },
  paceContainer: { marginTop: 10, alignItems: 'center' },
  paceLabel: { color: '#888', fontSize: 14 },
  paceValue: { color: '#FFD700', fontSize: 24, fontWeight: 'bold' },
  divider: { height: 1, width: '60%', backgroundColor: '#333', marginVertical: 20 },
  reminderList: { height: 200, paddingHorizontal: 30 },
  listTitle: { color: '#00FF9D', marginBottom: 10, fontSize: 16, fontWeight: 'bold' },
  listSubTitle: { color: '#FFD700', marginTop: 10, marginBottom: 5, fontSize: 14 },
  reminderItem: { color: '#aaa', fontSize: 12, marginBottom: 5 },
  button: {
    margin: 30,
    height: 70,
    borderRadius: 35,
    justifyContent: 'center',
    alignItems: 'center',
  },
  buttonStart: { backgroundColor: '#00FF9D' },
  buttonStop: { backgroundColor: '#FF3B30' },
  buttonText: { fontSize: 22, fontWeight: 'bold', color: '#000' },
});