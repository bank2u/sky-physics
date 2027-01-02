---
name: simulation-patterns
description: คลังแบบแผน simulation ที่ใช้ซ้ำข้ามเรื่อง (กราฟ, การยิงวัตถุ, เวกเตอร์ 3 มิติ) และกฎการเพิ่ม pattern ใหม่. ใช้โดย build-workflow เมื่อต้องเลือกหรือสร้าง simulation.
---

# Simulation Patterns

คลัง simulation ที่ใช้ซ้ำได้ อยู่ใน `shared/sim/` — ใช้ซ้ำก่อนสร้างใหม่เสมอ

## Pattern ที่มี (อัปเดตเมื่อเพิ่ม)
- `graph.js` — วาดกราฟ x-y, รองรับ realtime update + เส้นกริด (ใช้ token `--grid`)
- `projectile.js` — วิถีการเคลื่อนที่แบบโพรเจกไทล์ ปรับมุม/ความเร็ว
- `vector3d.js` — เวกเตอร์ 3 มิติบนมือขวา หมุนดูได้: ท่า แบมือ/กำมือ, มุมแนะนำ `setHome(theta, phi)` + `goHome()` / `isHome()` (หน้าเรื่องกำหนด), ลาก/บีบซูม (`window.SimPatterns.vector3d`) — ต้องโหลด `hand3d.js` ก่อน
- `hand3d.js` — โมเดลมือขวา 3 มิติ สัดส่วนตามกระดูกจริง งอนิ้วได้ (`window.SimPatterns.hand3d`, ใช้โดย `vector3d.js`)
- `charge-field.js` — ประจุ +/− เคลื่อนที่ตั้งฉากกับสนามแม่เหล็ก × / • เป็นวงกลม เล่น/ทีละจังหวะ/ลากหมุนทิศ v, ซ่อน F ได้ (`reveal`) (`window.SimPatterns.chargeField`)
- `refraction.js` — รังสีตกกระทบ/หักเห/สะท้อนกลับหมดภายใน ปรับมุมตกกระทบและดัชนีหักเหของตัวกลาง 2 ฝั่ง (กฎของสเนลล์ + มุมวิกฤต)
- `motion-graphs.js` — รถวิ่งบนถนนตรง + กราฟ x-t/v-t/a-t วาดสดตามเวลาจริง แกนเวลาร่วมกัน (`window.SimPatterns.motionGraphs`)
- `circuit-ohm.js` — วงจรไฟฟ้าอย่างง่าย (แบตเตอรี่ + หลอดไฟ) สลับอนุกรม/ขนาน จุดประจุไหลด้วยอัตราเร็ว ∝ กระแส, หลอดสว่างตาม I (`window.SimPatterns.circuitOhm`)
- `wave-interference.js` — การซ้อนทับของคลื่นสองขบวน + การแทรกสอดสองแหล่งกำเนิดอาพันธ์ (Young's double slit), ปรับความถี่/แอมพลิจูด/ระยะห่างช่องคู่ (`window.SimPatterns.waveInterference`)
- `mirrors-lenses.js` — ray diagram กระจกเว้า/นูน และเลนส์นูน/เว้า ลากวัตถุหรือปรับระยะวัตถุ/ความยาวโฟกัส เห็นภาพจริง/เสมือนสลับกันที่จุดโฟกัส (`window.SimPatterns.mirrorsLenses`)
- `sound-wave.js` — โมเลกุลอากาศสั่นตามยาว (อัด-ขยาย) คู่กับกราฟความดัน + เสียงจริงผ่าน Web Audio API ปรับความถี่/แอมพลิจูด (`window.SimPatterns.soundWave`)
- `heat-transfer.js` — การถ่ายโอนความร้อนแบบนำ (แท่งโลหะ, diffusion ระหว่างจุด) และแบบพา (ของไหลหมุนวนตามการลอยตัว) สลับโหมดได้ (`window.SimPatterns.heatTransfer`)
- `gas-particles.js` — โมเลกุลแก๊สชนผนัง/ชนกันแบบยืดหยุ่นในกล่อง ลูกสูบปรับปริมาตร คำนวณความดันจาก Σv² และวาดกราฟ P-V สด (`window.SimPatterns.gasParticles`)
- `friction.js` — กล่องบนพื้น (พื้นเลื่อนแบบสายพาน) กดค้างปุ่มเพื่อผลัก ปล่อยแล้วดูแรงเสียดทานฉุดจนหยุด ปรับแรงผลัก/μ/มวล เห็นแรงลัพธ์และความเร่งแบบเรียลไทม์ (`window.SimPatterns.friction`)
- `circular-motion.js` — วัตถุหมุนเป็นวงกลม แสดงเวกเตอร์ v/a ติดตัว ปุ่ม "ตัดเชือก" แล้วเทียบแนวสัมผัส (จริง) กับแนวรัศมี (ความเข้าใจผิด) พร้อมกัน ปรับรัศมี/ความเร็ว/มวล (`window.SimPatterns.circularMotion`)
- `shm.js` — มวลติดสปริงสั่น + วงกลมอ้างอิง คู่กับกราฟ x-t/v-t/a-t วาดสดแกนเวลาร่วมกัน เวกเตอร์ v/a บนมวลปรับขนาดตามตำแหน่งจริง ปรับ k/m/แอมพลิจูด (`window.SimPatterns.shm`)
- `collision.js` — รถสองคันชนกันบน track 1 มิติแบบ slow-motion ปรับมวล/ความเร็วต้น/สัมประสิทธิ์การคืนตัว e เห็นลูกศรแรงเท่ากันสองทาง (กฎข้อ 3) และกราฟแท่งโมเมนตัม/พลังงานจลน์ก่อน-หลังชน (`window.SimPatterns.collision`)
- `electric-field.js` — วางประจุ +/− ได้อิสระ เห็นเส้นสนามปรับรูปทันที ปล่อยประจุทดสอบเคลื่อนตามแรงลัพธ์จริง (ไม่ใช่ตามเส้นสนาม) แสดง E และ F แบบเรียลไทม์ (`window.SimPatterns.electricField`)
- `pendulum.js` — ลูกตุ้มอย่างง่ายแกว่งเป็นส่วนโค้ง (small-angle) ปรับความยาวเชือก/มุมเริ่มต้น/มวล + ปุ่มสลับ g (Earth/Moon) แสดงคาบ/ความถี่/มุมปัจจุบัน จุดสอน: มวลไม่มีผลต่อคาบ (`window.SimPatterns.pendulum`)

## วิธีใช้
- spec ระบุ field "simulation pattern ที่ใช้" → เรียกไฟล์ตรงนั้น
- แต่ละ pattern รับ config (ตัวแปร, ช่วงค่า) จาก control แล้ว render ลงโซน simulation

## กฎการเพิ่ม pattern ใหม่
- ตั้งชื่อไฟล์ kebab-case สื่อความหมาย (เช่น `pendulum.js`)
- ใช้ design token จาก styles.css (`--accent`, `--grid`, `--sim-bg`) — ห้าม hex ตรงๆ
- รับ input เป็น config object, expose ฟังก์ชัน init/update ให้ control เรียก
- เขียนให้ generic พอใช้ซ้ำในเรื่องอื่นได้ ไม่ผูกกับเรื่องเดียว
- เพิ่มชื่อ pattern เข้ารายการด้านบนนี้ด้วย

## สัญญาสำหรับ live sync (sim ใหม่ทุกตัวควรมี)
- **getter ของทุก param** และ **setter แบบ absolute** (`setAngle(42)`) — ห้ามมีแค่ toggle/เพิ่มลด เพราะนักเรียนต้อง set ค่าตามครูได้ตรงๆ
- **เวลาอิงนาฬิกาจริง** (wall-clock) ไม่ใช่นับ frame
- `getPlayState(): {playing, t}` และ `applyPlayState({playing, t, elapsedMs})` — `t` คือหน่วยเวลาของ sim เอง; `elapsedMs` = เวลาที่ผ่านไปตั้งแต่ครูส่ง เพื่อกระโดดไปเวลาปัจจุบัน
- sim ที่ integrate ทีละ step: DT คงที่ + จำกัด catch-up ต่อ callback (ห้าม re-anchor เวลา) + ค่า max-ticks เดียวที่ใช้ร่วมกันทั้ง live loop และ fast-forward (ดู `electric-field.js`)
- drag บน canvas รายงานผ่าน option `onParamChange(name)`
- sim 3 มิติ: `getView`/`setView` + option `onViewChange`; `setView` ต้องไม่ยิง `onViewChange` (กัน loop) และไม่ sync zoom radius (ดู `vector3d.js`)
- **สุ่ม = ต้องใช้ seeded PRNG** (mulberry32, seed คงที่ที่สร้างใหม่ทุกครั้งที่ init/reset; ไม่ใช้ `Math.random()` ตรงๆ) เพื่อให้ layout เริ่มต้นเหมือนกันทุกจอ — ไม่ส่ง seed ผ่าน protocol (ดู `shared/sim/gas-particles.js`) · ค่าที่ลดลงต่อเฟรมต้องคิดตาม `dt` (เช่น `Math.pow(k, dt*60)`) ไม่งั้นจอ 120 Hz กับ 60 Hz จะได้ค่าต่างกัน
- สัญญาเต็มและเหตุผล: `_system/ARCHITECTURE.md` §8
