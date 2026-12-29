"use client";

import { BookOpen, Sparkles, Server, Folder, X } from "lucide-react";

interface ReadmeModalProps {
  open: boolean;
  onClose: () => void;
}

export default function ReadmeModal({ open, onClose }: ReadmeModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4 anim-fade">
      <div className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-xl border border-white/10 bg-[#12161f] shadow-2xl overflow-hidden anim-modal">
        <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-3.5 shrink-0">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-slate-300" />
            <h2 className="text-sm font-medium text-slate-100">
              README · 平台说明与能力边界
            </h2>
          </div>
          <button
            onClick={onClose}
            className="rounded p-1 text-slate-500 hover:text-slate-200 hover:bg-white/[0.06] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5 text-xs leading-relaxed text-slate-300">
          <section className="space-y-2">
            <h3 className="text-[13px] font-medium text-slate-100">
              一、 快速验证：从空项目现场生成可运行的 React 应用
            </h3>
            <ol className="list-decimal pl-5 space-y-1 text-slate-400">
              <li>
                点击左侧栏顶部 <strong className="text-emerald-300">+ 新建</strong> 按钮。
              </li>
              <li>
                输入需求，例如 <code className="rounded bg-white/[0.07] px-1.5 py-0.5 font-mono text-[11px] text-slate-200">生成一个可玩的 React 2048</code>，点击「创建并生成」。
              </li>
              <li>
                工作区会通过服务端 <code className="rounded bg-white/[0.07] px-1 py-0.5 font-mono text-[11px] text-slate-200">POST /api/generate</code> 实时流式输出模型代码生成过程与内容（无假降级、无预置模板替换）。
              </li>
              <li>
                完成后可在右侧 <strong className="text-slate-200">代码</strong> 页查看独立源码文件（如 <code className="font-mono text-[11px]">src/App.jsx</code>、<code className="font-mono text-[11px]">src/gameLogic.js</code>、<code className="font-mono text-[11px]">src/styles.css</code>），并在 <strong className="text-slate-200">预览</strong> 页直接操作交互；继续在对话中输入修改需求可多轮迭代并保留版本快照。
              </li>
            </ol>
          </section>

          <section className="space-y-2.5">
            <h3 className="text-[13px] font-medium text-slate-100">
              二、 哪些是真实实现，哪些是模拟 / 示例
            </h3>
            <div className="space-y-2">
              <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/[0.06] p-3 flex items-start gap-2.5">
                <Sparkles className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-medium text-emerald-200">
                    实时生成（左侧标注 Live）— 真实实现
                  </div>
                  <p className="mt-0.5 text-slate-400">
                    服务端代理调用真实大模型（NDJSON 实时流式输出），按 XML 多文件协议解析独立源码；浏览器端通过本地托管的 React 18 + Babel Standalone 实时编译运行于沙箱 iframe，支持多轮修改、版本快照恢复与运行时报错捕获。服务端已内置 IP 限流、每日配额、并发锁（maxConcurrency=1）与 <code className="font-mono text-[11px]">/api/health</code> 健康检查。
                  </p>
                </div>
              </div>

              <div className="rounded-lg border border-amber-500/25 bg-amber-500/[0.05] p-3 flex items-start gap-2.5">
                <Server className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-medium text-amber-200">
                    AIOps 集群运维（左侧标注 模拟）— 浏览器内模拟演示
                  </div>
                  <p className="mt-0.5 text-slate-400">
                    节点/服务指标、Chaos 故障注入（CPU 飙升、OOM 崩溃、节点失联、网关 5xx）、动态告警、回滚/扩容/排水及审计日志均为前端模拟，用于展示自然语言驱动运维的交互闭环。内置严格目标校验：输入不存在的服务名或节点名时直接拦截并提示可用目标列表。
                  </p>
                </div>
              </div>

              <div className="rounded-lg border border-white/10 bg-white/[0.03] p-3 flex items-start gap-2.5">
                <Folder className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-medium text-slate-200">
                    预置项目（左侧标注 示例）— 演示样例
                  </div>
                  <p className="mt-0.5 text-slate-400">
                    预置的 2048 小游戏、任务管理应用、番茄钟计时器与 Markdown 便签仅用于展示多项目/子会话工作台与历史版本恢复体验，不代表实时模型生成结果。
                  </p>
                </div>
              </div>
            </div>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-[13px] font-medium text-slate-100">
              三、 数据持久化与安全边界
            </h3>
            <ul className="list-disc pl-5 space-y-1 text-slate-400">
              <li>
                项目列表、子会话消息、代码版本快照及集群模拟状态均持久化在浏览器 <code className="font-mono text-[11px]">localStorage</code> 中，刷新页面不丢失；点击左侧栏右上角「重置」可恢复默认示例。
              </li>
              <li>
                后端推理地址、模型名与配额仅保存在服务端环境变量中，不向前端暴露。
              </li>
              <li>
                若实时模型请求超时、限流或不可用，界面会如实展示错误信息，不做假降级替换。
              </li>
            </ul>
          </section>
        </div>

        <div className="flex justify-end border-t border-white/[0.07] px-5 py-3 shrink-0">
          <button
            onClick={onClose}
            className="rounded-md bg-slate-100 px-4 py-1.5 text-xs font-medium text-slate-900 hover:bg-white cursor-pointer"
          >
            知道了
          </button>
        </div>
      </div>
    </div>
  );
}
