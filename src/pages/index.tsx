import type {ReactNode} from 'react';
import clsx from 'clsx';
import Link from '@docusaurus/Link';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import Layout from '@theme/Layout';
import Heading from '@theme/Heading';

import styles from './index.module.css';

function HomepageHeader() {
  const {siteConfig} = useDocusaurusContext();
  return (
    <header className={clsx('hero hero--primary', styles.heroBanner)}>
      <div className="container">
        <Heading as="h1" className="hero__title">
          {siteConfig.title}
        </Heading>
        <p className="hero__subtitle">{siteConfig.tagline}</p>
        <div className={styles.buttons}>
          <Link
            className="button button--secondary button--lg"
            to="/01-423ac12a">
            进入根据地 →
          </Link>
        </div>
      </div>
    </header>
  );
}

export default function Home(): ReactNode {
  const {siteConfig} = useDocusaurusContext();
  return (
    <Layout
      title={siteConfig.title}
      description="技术根据地 —— 一块一块造根据地，从知其然到知其所以然">
      <HomepageHeader />
      <main>
        <div className="container" style={{padding: '2rem 0'}}>
          <div className="row">
            <div className="col col--6">
              <h2>这是什么</h2>
              <p>
                这不是一份 6 个月大而全的学习计划，而是「一块一块造根据地」。
                每打下一块足够深的技术根据地，底气就实一分。没有预设路线，
                也不画全景地图，永远只盯着下一块。
              </p>
            </div>
            <div className="col col--6">
              <h2>当前进度 · Spring 框架线</h2>
              <ul>
                <li>✅ 根据地一：Spring Boot 自动装配</li>
                <li>✅ 根据地二：Spring Bean 生命周期</li>
                <li>✅ 根据地三：Spring AOP</li>
                <li>✅ 根据地四：Spring MVC 请求处理</li>
                <li>✅ 根据地五：Spring 事务机制</li>
                <li>✅ 根据地六：MyBatis</li>
                <li>✅ 根据地七：Spring 缓存抽象</li>
                <li>✅ 根据地八：缓存一致性与三大问题</li>
                <li>✅ 根据地九：Spring 事件机制</li>
                <li>✅ 根据地十：Spring 校验 / 数据绑定</li>
                <li>✅ 根据地十一：自定义 Starter</li>
              </ul>
              <p style={{fontSize: '0.9rem', color: 'var(--ifm-color-emphasis-600)'}}>
                未来将扩展：中间件线 / 消息队列线 / 数据库线 / JVM 线 / Agent 开发线 / 其它语言线
              </p>
            </div>
          </div>
        </div>
      </main>
    </Layout>
  );
}
