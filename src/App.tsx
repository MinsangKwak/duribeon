import { Partner } from './Partner';

export function App() {
  return (
    <main className="page">
      <section className="hero">
        <Partner size={160} />
        <h1 className="title">두리번</h1>
        <p className="lead">세상은 진기한 것으로 가득해. 오늘은 뭘 발견할까?</p>
      </section>
      <section className="panel">
        <h2 className="sec">지금 만드는 중</h2>
        <ol className="steps">
          <li>찍기: 꽃 · 나무 · 거리의 사물을 카메라로 찍으면 무엇인지 알아봐요</li>
          <li>알기: 짧은 이야기를 읽고 한 문제를 맞히면 내 발견이 돼요</li>
          <li>자라기: 발견을 먹고 파트너 번이가 자라요</li>
          <li>만나기: 친구와 휴대폰을 맞대면 인연 카드를 나눠요</li>
        </ol>
      </section>
    </main>
  );
}
